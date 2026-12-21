import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { autopayEvents } from "../src/server/autopay";
import {
  makePass,
  phoneCardEntry,
  readPass,
  startPhoneCard,
  submitPhoneCard,
} from "../src/server/phone-card";

// Card by phone (owner, 2026-12-21), with Stripe and the database faked as autopay.test.ts does.

const ORIGIN = "https://app.test";

const invoice = {
  invoice_id: "i1",
  company_id: "c1",
  job_id: "j1",
  number: 2001,
  status: "sent",
  monthly: false,
  balance_cents: 16_400,
  payment_pending: false,
  company_name: "Blue Wave Pools",
  settings: { card_fee_bps: 300 },
  timezone: "America/Phoenix",
  stripe_account_id: "acct_shop",
  charges_enabled: true,
  customer: { id: "cu1", name: "Jane Smith", email: null, autopay: false },
  method: null,
};
const customer = {
  company_id: "c1",
  customer_id: "cu1",
  customer_name: "Jane Smith",
  customer_email: null,
  company: { name: "Blue Wave Pools", settings: {} },
  stripe_account_id: "acct_shop",
  charges_enabled: true,
};

type Call = { fn: string; args: Record<string, unknown> };

function fakeDb(answers: Record<string, unknown> = {}, refuse: string[] = []) {
  const calls: Call[] = [];
  const all: Record<string, unknown> = {
    autopay_details: invoice,
    card_request_details: customer,
    card_request_link: { token: "req_1" },
    stripe_record_invoice_payment: { payment: "succeeded", status: "paid", paid_now: true },
    autopay_save_method: { replaced: [] },
    ...answers,
  };
  const db = {
    async rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      if (refuse.includes(fn))
        return { data: null, error: { code: "42501", message: "Invoice not found" } };
      return { data: all[fn] ?? null, error: null };
    },
  };
  const of = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  return { db: db as unknown as SupabaseClient, calls, of };
}

function fakeStripe(over: { charge?: Error; setup?: string | Error; type?: string } = {}) {
  const intents: { params: Stripe.PaymentIntentCreateParams; opts: Stripe.RequestOptions }[] = [];
  const setups: { params: Stripe.SetupIntentCreateParams; opts: Stripe.RequestOptions }[] = [];
  const canceled: string[] = [];
  const stripe = {
    customers: { create: async () => ({ id: "cus_jane" }) },
    paymentMethods: {
      retrieve: async (id: string) => ({
        id,
        type: over.type ?? "card",
        customer: "cus_jane",
        card: { brand: "visa", last4: "4242", exp_month: 4, exp_year: 2030 },
      }),
      detach: async () => ({}),
    },
    paymentIntents: {
      create: async (params: Stripe.PaymentIntentCreateParams, opts: Stripe.RequestOptions) => {
        intents.push({ params, opts });
        if (over.charge) throw over.charge;
        return {
          id: "pi_1",
          status: "succeeded",
          amount: params.amount,
          metadata: params.metadata,
          customer: params.customer ?? null,
          payment_method: params.payment_method,
        };
      },
    },
    setupIntents: {
      create: async (params: Stripe.SetupIntentCreateParams, opts: Stripe.RequestOptions) => {
        setups.push({ params, opts });
        if (over.setup instanceof Error) throw over.setup;
        return { id: "seti_1", status: over.setup ?? "succeeded" };
      },
      cancel: async (id: string) => canceled.push(id),
    },
  };
  return { stripe: stripe as unknown as Stripe, intents, setups, canceled };
}

const cardError = (message: string, code = "card_declined") =>
  Object.assign(new Error(message), { type: "StripeCardError", code });
const pay = () => makePass({ kind: "invoice", id: "i1" });
const add = () => makePass({ kind: "customer", id: "cu1", request: "req_1" });

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-secret");
  vi.stubEnv("RESEND_API_KEY", "");
});

describe("the form's pass", () => {
  it("is good for 30 minutes and can't be changed", () => {
    const pass = makePass({ kind: "invoice", id: "i1" }, 0);
    expect(readPass(pass, 29 * 60_000)).toMatchObject({ kind: "invoice", id: "i1" });
    expect(readPass(pass, 30 * 60_000)).toBeNull();
    const other = Buffer.from(
      JSON.stringify({ kind: "invoice", id: "i2", expires: 9e15 }),
    ).toString("base64url");
    expect(readPass(`${other}.${pass.split(".")[1]}`, 0)).toBeNull();
    for (const bad of ["", "x", "a.b", `${pass}.x`]) expect(readPass(bad, 0)).toBeNull();
  });

  it("is given only to someone the database lets manage the shop", async () => {
    const user = fakeDb({}, ["autopay_details", "card_request_link"]);
    const f = { stripe: fakeStripe().stripe, db: fakeDb().db, key: "pk_test" };
    await expect(startPhoneCard(user.db, { kind: "invoice", id: "i1" }, f)).rejects.toThrow();
    await expect(startPhoneCard(user.db, { kind: "customer", id: "cu1" }, f)).rejects.toThrow();
    const entry = await startPhoneCard(fakeDb().db, { kind: "invoice", id: "i1" }, f);
    expect(entry).toMatchObject({
      kind: "invoice",
      customer: "Jane Smith",
      feeBps: 300,
      invoice: { number: 2001, balanceCents: 16_400 },
      canSave: true,
      account: "acct_shop",
    });
  });

  it("doesn't open for an invoice that can't be paid, and hides saving when autopay is off", async () => {
    const open = (over: object) =>
      phoneCardEntry(pay(), {
        stripe: fakeStripe().stripe,
        db: fakeDb({ autopay_details: { ...invoice, ...over } }).db,
        key: "pk_test",
      });
    await expect(open({ status: "draft" })).rejects.toThrow("Send the invoice first.");
    await expect(open({ status: "paid" })).rejects.toThrow("already paid");
    await expect(open({ payment_pending: true })).rejects.toThrow("already processing");
    await expect(open({ charges_enabled: false })).rejects.toThrow("Set up online payments");
    expect((await open({ settings: { autopay: false } })).canSave).toBe(false);
  });
});

describe("Take Card by Phone", () => {
  it("charges the balance and the card fee on the shop's account, and records it once", async () => {
    const s = fakeStripe();
    const d = fakeDb();
    const r = await submitPhoneCard(pay(), { paymentMethod: "pm_1", totalCents: 16_892 }, ORIGIN, {
      stripe: s.stripe,
      db: d.db,
    });
    expect(r.message).toBe("Charged $168.92 to Visa •••• 4242.");
    expect(s.intents[0]!.params).toMatchObject({
      amount: 16_892,
      payment_method: "pm_1",
      payment_method_types: ["card"],
      confirm: true,
      error_on_requires_action: true,
      metadata: { kind: "phone_card", invoice_id: "i1", card_fee_cents: "492" },
    });
    expect(s.intents[0]!.params.customer).toBeUndefined();
    expect(s.intents[0]!.params.setup_future_usage).toBeUndefined();
    expect(s.intents[0]!.opts).toEqual({
      stripeAccount: "acct_shop",
      idempotencyKey: "phone-card-i1-pm_1",
    });
    // The fee is the shop's, never part of the payment on the invoice.
    expect(d.of("stripe_record_invoice_payment")).toEqual([
      {
        target_invoice: "i1",
        session_id: "pi_1",
        intent_id: "pi_1",
        amount: 16_400,
        pay_method: "card",
        pay_status: "succeeded",
        paid_account: "acct_shop",
      },
    ]);
    expect(d.of("stripe_record_card_fee")[0]).toMatchObject({ intent_id: "pi_1", fee: 492 });
    expect(d.of("autopay_save_method")).toEqual([]);
  });

  it("keeps the card when Save for Autopay is on", async () => {
    const s = fakeStripe();
    const d = fakeDb();
    const r = await submitPhoneCard(
      pay(),
      { paymentMethod: "pm_1", save: true, totalCents: 16_892 },
      ORIGIN,
      { stripe: s.stripe, db: d.db },
    );
    expect(r.message).toContain("autopay is on");
    expect(s.intents[0]!.params).toMatchObject({
      customer: "cus_jane",
      setup_future_usage: "off_session",
    });
    expect(d.of("autopay_save_method")[0]).toMatchObject({
      target_customer: "cu1",
      payment_method: "pm_1",
      last_four: "4242",
      turn_on: true,
    });
  });

  it("refuses when the amount isn't the one shown, the card isn't a card, or the pass is old", async () => {
    const s = fakeStripe();
    const run = (pass: string, input: object, stripe = s.stripe) =>
      submitPhoneCard(pass, { paymentMethod: "pm_1", totalCents: 16_892, ...input }, ORIGIN, {
        stripe,
        db: fakeDb().db,
      });
    await expect(run(pay(), { totalCents: 16_400 })).rejects.toThrow("amount owed has changed");
    await expect(run(pay(), { paymentMethod: "tok_1" })).rejects.toThrow("Enter the card again.");
    await expect(run(pay(), {}, fakeStripe({ type: "us_bank_account" }).stripe)).rejects.toThrow(
      "Enter the card again.",
    );
    await expect(run(makePass({ kind: "invoice", id: "i1" }, 0), {})).rejects.toThrow("expired");
    expect(s.intents).toEqual([]);
  });

  it("says why a card was declined and records nothing", async () => {
    const run = async (error: Error) => {
      const d = fakeDb();
      const said = await submitPhoneCard(
        pay(),
        { paymentMethod: "pm_1", save: true, totalCents: 16_892 },
        ORIGIN,
        { stripe: fakeStripe({ charge: error }).stripe, db: d.db },
      ).catch((e: Error) => e.message);
      expect(d.of("stripe_record_invoice_payment")).toEqual([]);
      expect(d.of("autopay_save_method")).toEqual([]);
      return said;
    };
    expect(await run(cardError("Your card was declined."))).toBe("Your card was declined.");
    expect(await run(cardError("x", "authentication_required"))).toContain("Send them a link");
    // No answer isn't a decline: the card may have been charged.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await run(new Error("socket hang up"))).toContain("Look at the invoice");
  });

  it("still says it was charged when recording fails, and Stripe's event records it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = fakeStripe();
    const r = await submitPhoneCard(pay(), { paymentMethod: "pm_1", totalCents: 16_892 }, ORIGIN, {
      stripe: s.stripe,
      db: fakeDb({}, ["stripe_record_invoice_payment"]).db,
    });
    expect(r.message).toBe(
      "Charged $168.92 to Visa •••• 4242. It shows on the invoice in a minute.",
    );
    const d = fakeDb();
    const event = {
      id: "evt_1",
      type: "payment_intent.succeeded",
      account: "acct_shop",
      data: { object: { id: "pi_1", amount: 16_892, metadata: s.intents[0]!.params.metadata } },
    } as unknown as Stripe.Event;
    expect(await autopayEvents(ORIGIN, s.stripe)(event, d.db)).toBe(true);
    expect(d.of("stripe_record_invoice_payment")[0]).toMatchObject({
      session_id: "pi_1",
      amount: 16_400,
      paid_account: "acct_shop",
    });
  });
});

describe("Add Card by Phone", () => {
  const run = (over: Parameters<typeof fakeStripe>[0] = {}) => {
    const s = fakeStripe(over);
    const d = fakeDb();
    const said = submitPhoneCard(add(), { paymentMethod: "pm_1" }, ORIGIN, {
      stripe: s.stripe,
      db: d.db,
    });
    return { s, d, said };
  };

  it("checks the card with its bank, saves it, and turns autopay on without charging", async () => {
    const { s, d, said } = run();
    expect((await said).message).toBe("Visa •••• 4242 is saved and autopay is on.");
    expect(s.intents).toEqual([]);
    expect(s.setups[0]!.params).toMatchObject({
      customer: "cus_jane",
      payment_method: "pm_1",
      usage: "off_session",
      confirm: true,
    });
    expect(s.setups[0]!.opts.stripeAccount).toBe("acct_shop");
    expect(d.of("autopay_save_method")[0]).toMatchObject({ target_customer: "cu1", turn_on: true });
  });

  it("saves nothing when the bank declines or wants the customer", async () => {
    const declined = run({ setup: cardError("Your card was declined.") });
    await expect(declined.said).rejects.toThrow("Your card was declined.");
    const asks = run({ setup: "requires_action" });
    await expect(asks.said).rejects.toThrow("Send them a link");
    expect(asks.s.canceled).toEqual(["seti_1"]);
    for (const r of [declined, asks]) expect(r.d.of("autopay_save_method")).toEqual([]);
  });
});
