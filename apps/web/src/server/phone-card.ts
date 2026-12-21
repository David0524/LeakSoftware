import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import {
  autopaySettings,
  cardFeeBps,
  formatCents,
  phoneCardCharge,
  savedMethodLabel,
} from "@leakbook/core";
import { adminClient } from "./admin";
import { declined, methodSummary, saveMethod, type AutopayDetails } from "./autopay";
import { Fault, Refusal, dbFailure } from "./failures";
import { sendReceipt } from "./invoices";
import { notifyPaidIntent } from "./notify-events";
import {
  PaymentsNotConfigured,
  saveCardFee,
  stripeClient,
  stripeCustomerFor,
  stripePublishableKey,
} from "./stripe";

// Card by phone (owner, 2026-12-21): an owner or admin types the card a customer reads out, to
// save it for autopay or to pay an invoice. The fields are Stripe's (Elements), so only a
// PaymentMethod id reaches this server; the charge is a direct charge on the shop's account, as
// every other payment is.
//
// The form is opened with a pass: a signed token for one customer or invoice, good for 30
// minutes, given only to someone the database says manages the shop. The website opens it in a
// sheet, the apps in their in-app browser (which has no sign-in) at /in-app/card/<pass>.

export const PHONE_CARD = "phone_card";
const PASS_MINUTES = 30;

interface Pass {
  kind: "customer" | "invoice";
  id: string;
  /** For a customer: their Request Card on File token, which names the shop's Stripe account. */
  request?: string;
  expires: number;
}

function sign(body: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new PaymentsNotConfigured();
  return createHmac("sha256", secret).update(`phone-card.${body}`).digest("base64url");
}

export function makePass(p: Omit<Pass, "expires">, now = Date.now()): string {
  const pass: Pass = { ...p, expires: now + PASS_MINUTES * 60_000 };
  const body = Buffer.from(JSON.stringify(pass)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readPass(token: string, now = Date.now()): Pass | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature);
  const right = Buffer.from(sign(body));
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
  const pass = JSON.parse(Buffer.from(body, "base64url").toString()) as Pass;
  return pass.expires > now ? pass : null;
}

async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw dbFailure(error);
  return data as T;
}

interface Deps {
  stripe?: Stripe | null;
  db?: SupabaseClient | null;
}

function deps(d: Deps = {}) {
  const stripe = d.stripe === undefined ? stripeClient() : d.stripe;
  const db = d.db === undefined ? adminClient() : d.db;
  if (!stripe || !db) throw new PaymentsNotConfigured();
  return { stripe, db };
}

/** What the form shows, and what Stripe's fields need. */
export interface PhoneCardEntry {
  pass: string;
  kind: "customer" | "invoice";
  shop: string;
  customer: string;
  feeBps: number;
  invoice: { number: number | null; balanceCents: number } | null;
  /** An invoice's form offers Save for Autopay. */
  canSave: boolean;
  publishableKey: string;
  account: string;
}

const NOT_READY = "Set up online payments in Settings › Payments and Deposits first.";
const EXPIRED = "This form has expired. Close it and open it again.";

interface CustomerDetails {
  company_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string | null;
  company: { name: string; settings: Record<string, unknown> | null };
  stripe_account_id: string | null;
  charges_enabled: boolean;
}

async function invoiceDetails(db: SupabaseClient, id: string) {
  const d = await rpc<AutopayDetails | null>(db, "autopay_details", { target_invoice: id });
  if (!d) throw new Refusal("Invoice not found.");
  if (d.status !== "sent" && d.status !== "partially_paid")
    throw new Refusal(
      d.status === "paid" ? "This invoice is already paid." : "Send the invoice first.",
    );
  if (d.balance_cents <= 0) throw new Refusal("Nothing is owed on this invoice.");
  if (d.payment_pending) throw new Refusal("A payment is already processing.");
  if (!d.stripe_account_id || !d.charges_enabled) throw new Refusal(NOT_READY);
  return { ...d, stripe_account_id: d.stripe_account_id };
}

async function customerDetails(db: SupabaseClient, request: string) {
  const d = await rpc<CustomerDetails | null>(db, "card_request_details", { link_token: request });
  if (!d) throw new Refusal("Customer not found.");
  if (!d.stripe_account_id || !d.charges_enabled) throw new Refusal(NOT_READY);
  return { ...d, stripe_account_id: d.stripe_account_id };
}

/**
 * Opens the form as the signed-in person (`user`): the database refuses anyone who isn't an
 * owner or admin of the invoice's or customer's shop.
 */
export async function startPhoneCard(
  user: SupabaseClient,
  target: { kind: "customer" | "invoice"; id: string },
  d: Deps & { key?: string | null } = {},
): Promise<PhoneCardEntry> {
  let request: string | undefined;
  if (target.kind === "invoice") await rpc(user, "autopay_details", { target_invoice: target.id });
  else
    request = (
      await rpc<{ token: string }>(user, "card_request_link", { target_customer: target.id })
    ).token;
  return phoneCardEntry(makePass({ ...target, request }), d);
}

/** The form's details for a pass (also /in-app/card/<pass>). */
export async function phoneCardEntry(
  token: string,
  d: Deps & { key?: string | null } = {},
): Promise<PhoneCardEntry> {
  const { db } = deps(d);
  const key = d.key === undefined ? stripePublishableKey() : d.key;
  if (!key) throw new PaymentsNotConfigured();
  const pass = readPass(token);
  if (!pass) throw new Refusal(EXPIRED);
  if (pass.kind === "invoice") {
    const i = await invoiceDetails(db, pass.id);
    return {
      pass: token,
      kind: "invoice",
      shop: i.company_name,
      customer: i.customer?.name ?? "The customer",
      feeBps: cardFeeBps(i.settings),
      invoice: { number: i.number, balanceCents: i.balance_cents },
      canSave: Boolean(i.customer) && autopaySettings(i.settings).on,
      publishableKey: key,
      account: i.stripe_account_id,
    };
  }
  const c = await customerDetails(db, pass.request ?? "");
  return {
    pass: token,
    kind: "customer",
    shop: c.company.name,
    customer: c.customer_name,
    feeBps: cardFeeBps(c.company.settings),
    invoice: null,
    canSave: true,
    publishableKey: key,
    account: c.stripe_account_id,
  };
}

const NEEDS_BANK =
  "This card’s bank wants the customer to approve it themselves. Send them a link instead.";

/** What went wrong at Stripe, in plain words. Nothing was charged or saved for a decline. */
function stripeProblem(e: unknown, charging: boolean): Error {
  const no = declined(e);
  if (no) {
    const code = (e as { code?: string }).code;
    return new Refusal(code === "authentication_required" ? NEEDS_BANK : no.message);
  }
  console.error("[phone card]", e instanceof Error ? e.message : String(e));
  return new Fault(
    charging
      ? "Stripe didn’t answer. Look at the invoice in a minute before trying again, so the card isn’t charged twice."
      : "Stripe couldn’t save the card. Try again in a moment.",
  );
}

/** The card behind a PaymentMethod id from the form, or a refusal: cards only. */
async function typedCard(stripe: Stripe, account: string, id: string) {
  if (!/^pm_[A-Za-z0-9_]+$/.test(id)) throw new Refusal("Enter the card again.");
  const pm = await stripe.paymentMethods
    .retrieve(id, {}, { stripeAccount: account })
    .catch(() => null);
  const summary = pm ? methodSummary(pm) : null;
  if (!pm || summary?.kind !== "card") throw new Refusal("Enter the card again.");
  return savedMethodLabel(summary);
}

/**
 * The form's button: saves the card for autopay (a customer), or charges the invoice's balance
 * and the shop's card fee, keeping the card too when `save` is on. `totalCents` is what the form
 * showed; the balance is read again here, and a different total is refused, so nobody is charged
 * an amount they weren't told.
 */
export async function submitPhoneCard(
  token: string,
  input: { paymentMethod: string; save?: boolean; totalCents?: number },
  origin: string,
  d: Deps = {},
): Promise<{ message: string }> {
  const { stripe, db } = deps(d);
  const pass = readPass(token);
  if (!pass) throw new Refusal(EXPIRED);
  if (pass.kind === "customer") return saveCard(stripe, db, pass, input.paymentMethod);

  const i = await invoiceDetails(db, pass.id);
  const charge = phoneCardCharge(i.balance_cents, cardFeeBps(i.settings));
  if (input.totalCents !== charge.totalCents)
    throw new Refusal("The amount owed has changed. Close this form and open it again.");
  const account = i.stripe_account_id;
  const label = await typedCard(stripe, account, input.paymentMethod);
  const save = Boolean(input.save) && Boolean(i.customer) && autopaySettings(i.settings).on;
  const customer = save
    ? await stripeCustomerFor(stripe, db, account, i.customer!, i.company_id)
    : undefined;
  let intent: Stripe.PaymentIntent;
  try {
    intent = await stripe.paymentIntents.create(
      {
        amount: charge.totalCents,
        currency: "usd",
        payment_method: input.paymentMethod,
        payment_method_types: ["card"],
        confirm: true,
        // Nobody is at the screen to answer the bank's question.
        error_on_requires_action: true,
        ...(customer ? { customer, setup_future_usage: "off_session" as const } : {}),
        description: `Invoice${i.number ? ` #${i.number}` : ""} · ${i.company_name}`,
        metadata: {
          kind: PHONE_CARD,
          invoice_id: i.invoice_id,
          company_id: i.company_id,
          ...(charge.feeCents ? { card_fee_cents: String(charge.feeCents) } : {}),
          ...(customer ? { save_for_customer: i.customer!.id } : {}),
        },
      },
      {
        stripeAccount: account,
        idempotencyKey: `phone-card-${i.invoice_id}-${input.paymentMethod}`,
      },
    );
  } catch (e) {
    throw stripeProblem(e, true);
  }
  if (intent.status !== "succeeded") throw new Refusal("The payment didn’t go through.");
  const done = `Charged ${formatCents(charge.totalCents)} to ${label}.`;
  try {
    await recordPhoneCard(stripe, db, account, intent, origin);
  } catch (e) {
    // The card is charged: never an error, which would invite a second charge. Stripe's event
    // records it.
    console.error("[phone card] recording", e instanceof Error ? e.message : String(e));
    return { message: `${done} It shows on the invoice in a minute.` };
  }
  return { message: save ? `${done} The card is saved and autopay is on.` : done };
}

/** Add Card by Phone: a SetupIntent checks the card with its bank; nothing is charged. */
async function saveCard(stripe: Stripe, db: SupabaseClient, pass: Pass, paymentMethod: string) {
  const c = await customerDetails(db, pass.request ?? "");
  const account = c.stripe_account_id;
  const label = await typedCard(stripe, account, paymentMethod);
  const customer = await stripeCustomerFor(
    stripe,
    db,
    account,
    { id: c.customer_id, name: c.customer_name, email: c.customer_email },
    c.company_id,
  );
  let setup: Stripe.SetupIntent;
  try {
    setup = await stripe.setupIntents.create(
      {
        customer,
        payment_method: paymentMethod,
        payment_method_types: ["card"],
        usage: "off_session",
        confirm: true,
        metadata: { kind: PHONE_CARD, customer_id: c.customer_id, company_id: c.company_id },
      },
      { stripeAccount: account, idempotencyKey: `phone-card-${c.customer_id}-${paymentMethod}` },
    );
  } catch (e) {
    throw stripeProblem(e, false);
  }
  if (setup.status !== "succeeded") {
    await stripe.setupIntents
      .cancel(setup.id, {}, { stripeAccount: account })
      .catch(() => undefined);
    throw new Refusal(NEEDS_BANK);
  }
  if (!(await saveMethod(stripe, db, account, c.customer_id, customer, paymentMethod)))
    throw new Fault("The card couldn’t be saved. Try again in a moment.");
  return { message: `${label} is saved and autopay is on.` };
}

/**
 * Records a charged card on its invoice: the payment, the card fee, the receipt email, the
 * team's notification, and the saved card. Run when it's charged and again by Stripe's
 * payment_intent.succeeded; the payment is keyed by its intent, so it's recorded once.
 */
export async function recordPhoneCard(
  stripe: Stripe,
  db: SupabaseClient,
  account: string,
  intent: Stripe.PaymentIntent,
  origin: string,
): Promise<boolean> {
  const invoiceId = intent.metadata.invoice_id;
  if (!invoiceId) return false;
  const fee = Math.max(Number(intent.metadata.card_fee_cents ?? 0) || 0, 0);
  const args = {
    target_invoice: invoiceId,
    // Payments are unique by Checkout Session; there is none here, so the intent stands in.
    session_id: intent.id,
    intent_id: intent.id,
    amount: intent.amount - fee,
    pay_method: "card",
    pay_status: "succeeded",
    paid_account: account,
  };
  type Recorded = { payment: string; paid_now: boolean };
  // Stripe's event can record it at the same moment: the second insert is refused, and trying
  // again finds the first.
  const r = await rpc<Recorded>(db, "stripe_record_invoice_payment", args).catch(() =>
    rpc<Recorded>(db, "stripe_record_invoice_payment", args),
  );
  if (r.payment === "ignored") return false;
  if (fee > 0)
    await saveCardFee(db, { session_id: null, intent_id: intent.id, fee, paid_account: account });
  if (r.paid_now) await sendReceipt(invoiceId, origin, db);
  await notifyPaidIntent(db, intent.id);
  if (intent.metadata.save_for_customer)
    await saveMethod(
      stripe,
      db,
      account,
      intent.metadata.save_for_customer,
      typeof intent.customer === "string" ? intent.customer : (intent.customer?.id ?? null),
      intent.payment_method as string | Stripe.PaymentMethod | null,
    );
  return true;
}
