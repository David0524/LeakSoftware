import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  applyBillingEvent,
  subscriptionStatus,
  pickTeamSize,
  readPrices,
  syncSubscriptionPrice,
} from "../src/server/billing";
import { DEFAULT_PRICES } from "@leakbook/core";

/** Records `from("subscription").update(values).eq(column, value)` calls. */
function fakeDb() {
  const updates: { values: Record<string, unknown>; where: [string, string] }[] = [];
  const db = {
    from(table: string) {
      expect(table).toBe("subscription");
      return {
        update(values: Record<string, unknown>) {
          return {
            async eq(column: string, value: string) {
              updates.push({ values, where: [column, value] });
              return { error: null };
            },
          };
        },
      };
    },
  };
  return { db: db as unknown as SupabaseClient, updates };
}

const event = (type: string, object: object) =>
  ({ id: `evt_${type}`, type, data: { object } }) as unknown as Stripe.Event;

describe("Sundeck Pro billing events", () => {
  it("maps Stripe's states to trialing, active, past due, or canceled", () => {
    expect(subscriptionStatus("trialing")).toBe("trialing");
    expect(subscriptionStatus("active")).toBe("active");
    expect(subscriptionStatus("unpaid")).toBe("past_due");
    expect(subscriptionStatus("incomplete_expired")).toBe("canceled");
  });

  it("links the shop to its Stripe subscription when checkout finishes", async () => {
    const { db, updates } = fakeDb();
    const applied = await applyBillingEvent(
      event("checkout.session.completed", {
        id: "cs_1",
        customer: "cus_1",
        subscription: "sub_1",
        metadata: { kind: "tidemark_subscription", company_id: "co_1" },
      }),
      db,
    );
    expect(applied).toBe(true);
    expect(updates[0]!.where).toEqual(["company_id", "co_1"]);
    expect(updates[0]!.values).toMatchObject({
      stripe_customer_id: "cus_1",
      stripe_subscription_id: "sub_1",
    });
  });

  it("keeps the status and renewal date current", async () => {
    const { db, updates } = fakeDb();
    await applyBillingEvent(
      event("customer.subscription.updated", {
        id: "sub_1",
        customer: "cus_1",
        status: "past_due",
        trial_end: null,
        metadata: { company_id: "co_1" },
        items: { data: [{ current_period_end: 1_800_000_000 }] },
      }),
      db,
    );
    expect(updates[0]!.values).toMatchObject({
      status: "past_due",
      current_period_end: new Date(1_800_000_000 * 1000).toISOString(),
    });
    await applyBillingEvent(
      event("customer.subscription.deleted", {
        id: "sub_1",
        customer: "cus_1",
        status: "active",
        metadata: {},
        items: { data: [] },
      }),
      db,
    );
    expect(updates[1]!.values).toMatchObject({ status: "canceled" });
    expect(updates[1]!.where).toEqual(["stripe_subscription_id", "sub_1"]);
  });

  it("leaves shop payments (deposits, invoices) to the payment handler", async () => {
    const { db, updates } = fakeDb();
    const applied = await applyBillingEvent(
      event("checkout.session.completed", { id: "cs_2", metadata: { kind: "quote_deposit" } }),
      db,
    );
    expect(applied).toBe(false);
    expect(updates).toHaveLength(0);
  });
});

/** Answers the reads syncSubscriptionPrice makes: subscription, company, and member count. */
function priceDb(services: string, people: number, teamSize?: number) {
  const rows: Record<string, unknown> = {
    subscription: { stripe_subscription_id: "sub_1", plan: "standard", status: "trialing" },
    company: { settings: { services, ...(teamSize ? { team_size: teamSize } : {}) } },
  };
  const saved: unknown[] = [];
  return {
    saved,
    // The shop's price list and own price: none, so the default prices.
    rpc: async () => ({ data: null, error: null }),
    from(table: string) {
      const q = {
        select: () => q,
        eq: () => q,
        update: (values: unknown) => {
          saved.push(values);
          return q;
        },
        maybeSingle: async () => ({ data: rows[table], error: null }),
        single: async () => ({ data: rows[table], error: null }),
        then: (done: (v: unknown) => unknown) => done({ count: people, error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient & { saved: unknown[] };
}

function fakeStripe(
  unitAmount: number,
  products: Record<string, { active: boolean; name: string }> = {},
) {
  const updates: unknown[] = [];
  const productCalls: string[] = [];
  const stripe = {
    products: {
      retrieve: async (id: string) => {
        if (!products[id])
          throw Object.assign(new Error("No such product"), { code: "resource_missing" });
        return { id, ...products[id] };
      },
      create: async ({ id, name }: { id: string; name: string }) => {
        productCalls.push(`create ${id}`);
        products[id] = { active: true, name };
        return { id };
      },
      update: async (id: string, params: { active: boolean; name: string }) => {
        productCalls.push(`update ${id}`);
        products[id] = params;
        return { id };
      },
    },
    subscriptions: {
      retrieve: async () => ({
        id: "sub_1",
        items: { data: [{ id: "si_1", price: { unit_amount: unitAmount, product: "prod_1" } }] },
      }),
      update: async (_id: string, params: unknown) => updates.push(params),
    },
  } as unknown as Stripe;
  return { stripe, updates, productCalls };
}

describe("Sundeck Pro price by package and people", () => {
  it("moves a growing pool shop to the next tier, prorated, under the package's own product", async () => {
    const { stripe, updates, productCalls } = fakeStripe(7_900);
    expect(await syncSubscriptionPrice("co_1", stripe, priceDb("pool", 3))).toBe(14_900);
    // Not the inactive product Checkout made (Stripe refuses new prices on it).
    expect(productCalls).toEqual(["create sundeckpro_pool_maintenance"]);
    expect(updates[0]).toMatchObject({
      items: [
        { id: "si_1", price_data: { product: "sundeckpro_pool_maintenance", unit_amount: 14_900 } },
      ],
      proration_behavior: "create_prorations",
    });
  });

  it("turns the package's product back on if it was turned off", async () => {
    const { stripe, productCalls } = fakeStripe(4_900, {
      sundeckpro_leak_detection: { active: false, name: "Sundeck Pro Leak Detection" },
    });
    expect(await syncSubscriptionPrice("co_1", stripe, priceDb("leak", 2))).toBe(9_900);
    expect(productCalls).toEqual(["update sundeckpro_leak_detection"]);
  });

  it("charges Both as Pool Maintenance plus $49, and leaves a right price alone", async () => {
    const { stripe, updates } = fakeStripe(7_900 + 4_900);
    expect(await syncSubscriptionPrice("co_1", stripe, priceDb("both", 2))).toBeNull();
    expect(updates).toHaveLength(0);
  });
});

describe("the team size the owner picks (owner, 2026-11-12)", () => {
  it("bills the picked size, or the active people when more", async () => {
    const picked = fakeStripe(7_900);
    expect(await syncSubscriptionPrice("co_1", picked.stripe, priceDb("pool", 1, 5))).toBe(14_900);
    const grown = fakeStripe(14_900);
    expect(await syncSubscriptionPrice("co_1", grown.stripe, priceDb("pool", 8, 5))).toBe(24_900);
  });

  it("saves a size from the active people up, and refuses fewer", async () => {
    const db = priceDb("pool", 2);
    expect(await pickTeamSize("co_1", 4, db)).toBeNull();
    expect(db.saved).toEqual([{ settings: { services: "pool", team_size: 4 } }]);
    expect(await pickTeamSize("co_1", 1, db)).toBe("Choose 2 to 50 people.");
    expect(db.saved).toHaveLength(1);
  });
});

describe("Published prices", () => {
  const rpcDb = (result: { data: unknown; error: { message: string } | null }) =>
    ({ rpc: async () => result }) as unknown as SupabaseClient;

  // The home page keeps prices from the database for a day, but the defaults (shown when the
  // database didn't answer) only a minute, so they can't stand in for real prices all day.
  it("says whether the prices came from the database", async () => {
    expect(await readPrices(null)).toEqual({ prices: DEFAULT_PRICES, fromDatabase: false });
    const failed = await readPrices(rpcDb({ data: null, error: { message: "timeout" } }));
    expect(failed).toEqual({ prices: DEFAULT_PRICES, fromDatabase: false });
    const saved = await readPrices(rpcDb({ data: {}, error: null }));
    expect(saved.fromDatabase).toBe(true);
  });
});
