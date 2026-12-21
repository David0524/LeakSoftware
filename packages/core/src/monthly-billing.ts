/**
 * Monthly billing (owner, 2026-11-15; docs/design/2026-11-15-monthly-billing.md): charges on a
 * visit, each customer's invoice day, and Send All. One wording for all four platforms (the
 * iPhone app checks its Swift copy against the `monthly-billing` fixtures).
 */
import { formatCents, type Cents } from "./money";

// ---------------------------------------------------------------------------
// Invoice day
// ---------------------------------------------------------------------------

/**
 * Invoice days with a name (owner, 2026-12-21: "1st weekday, last day, last weekday, last
 * friday"). The number is what's saved; the database works out the date
 * (app.invoice_day_date). First days fall in the next month, like the 1st to 28th; last days in
 * the month being billed.
 */
const NAMED_DAYS: Readonly<Record<number, string>> = {
  101: "First Weekday",
  102: "First Monday",
  103: "First Friday",
  203: "Last Friday",
  202: "Last Weekday",
  201: "Last Day",
};

/**
 * Days a monthly invoice can be drafted on, in the order they're offered: the 1st and the named
 * days, then the 2nd to the 28th (every month has them).
 */
export const INVOICE_DAYS: readonly number[] = [
  1,
  101,
  102,
  103,
  203,
  202,
  201,
  ...Array.from({ length: 27 }, (_, i) => i + 2),
];

/** An invoice day's name: "1st", "15th", "First Weekday", "Last Friday". */
export function invoiceDayLabel(day: number): string {
  return NAMED_DAYS[day] ?? ordinalDay(day);
}

/** Every invoice day as a form's options. */
export function invoiceDayChoices(): { value: string; label: string }[] {
  return INVOICE_DAYS.map((d) => ({ value: String(d), label: invoiceDayLabel(d) }));
}

/** 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd". */
export function ordinalDay(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** The shop's invoice day from its settings, else the 1st. */
export function shopInvoiceDay(settings: Record<string, unknown> | null | undefined): number {
  const raw = Number(settings?.invoice_day);
  return INVOICE_DAYS.includes(raw) ? raw : 1;
}

/** A day typed or chosen (a string from a form), else null (the shop's default). */
export function parseInvoiceDay(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined || input === "") return null;
  const n = Number(input);
  return INVOICE_DAYS.includes(n) ? n : null;
}

/** A plan's Invoice Day choice: "Shop Default (1st)", "15th" or "Last Friday". */
export function planInvoiceDayLabel(day: number | null | undefined, shopDay: number): string {
  return day ? invoiceDayLabel(day) : `Shop Default (${invoiceDayLabel(shopDay)})`;
}

export const INVOICE_DAY_FOOTER =
  "The day each customer’s monthly invoice is drafted, ready to review and send. Dates and first days bill the month before. Last days bill the month that’s ending, and work done after goes on the next invoice. A plan can use its own day.";

/** Settings › Payments › Monthly Invoices › Send Automatically (owner, 2026-11-16). */
export const AUTO_SEND_LABEL = "Send Automatically";

export const AUTO_SEND_FOOTER =
  "On: each customer’s invoice is sent on their invoice day, by email or a text from your shop’s number, with any charges added by then. Off: drafts wait for you to send them.";

/** Does the shop send monthly invoices by themselves? */
export function sendsMonthlyInvoices(settings: object | null | undefined): boolean {
  return (settings as { send_monthly_invoices?: unknown } | null)?.send_monthly_invoices === true;
}

/** The month page's Send All footer when the shop sends by itself. */
export const AUTO_SEND_ON_FOOTER =
  "These also go by themselves on each customer’s invoice day. Send All sends them now.";

/** A draft that couldn't go by itself: "Didn’t go on its invoice day: No email or mobile number". */
export function autoSendFailed(reason: string): string {
  return `Didn’t go on its invoice day: ${reason}`;
}

export const PLAN_INVOICE_DAY_FOOTER =
  "The day this customer’s monthly invoice is drafted. Dates and first days bill the month before; last days bill the month that’s ending.";

// ---------------------------------------------------------------------------
// Charges on a visit
// ---------------------------------------------------------------------------

export interface VisitCharge {
  id: string;
  job_id: string;
  price_book_item_id?: string | null;
  name: string;
  quantity: number;
  unit_price_cents: Cents;
  taxable?: boolean;
  billed_invoice_id?: string | null;
  added_at?: string;
  deleted_at?: string | null;
}

/** A charge's amount: quantity × price, in cents (as the database totals a line). */
export function chargeCents(c: { quantity: number; unit_price_cents: Cents }): Cents {
  return Math.round((Math.round(Number(c.quantity) * 100) * c.unit_price_cents) / 100);
}

/** "1 × $24.00", "2.5 × $8.00". */
export function chargeDetail(c: { quantity: number; unit_price_cents: Cents }): string {
  const q = Number(c.quantity);
  return `${Number.isInteger(q) ? q : q.toFixed(2).replace(/0$/, "")} × ${formatCents(c.unit_price_cents)}`;
}

/**
 * The price book items Add Charge offers: services and parts, not chemicals (those are added
 * under Chemicals) or detection and inspection fees, in the book's order.
 */
export function chargeItems<
  T extends { category?: string | null; chemical?: string | null; deleted_at?: string | null },
>(items: T[]): T[] {
  return items.filter(
    (i) => !i.deleted_at && !i.chemical && !NOT_CHARGES.includes(i.category ?? ""),
  );
}

/**
 * Price book categories Add Charge leaves out: chemicals (added under Chemicals), and leak
 * detection and inspection fees, which are jobs of their own, not charges on a visit.
 */
const NOT_CHARGES = ["Chemicals", "Detection", "Inspection"];

/** The Charges footer: where they're billed, or that they're on a sent invoice. */
export function chargesFooter(opts: {
  firstName: string;
  month: string;
  sentInvoice?: { number: number | null; sentOn: string } | null;
}): string {
  if (opts.sentInvoice)
    return `On invoice${opts.sentInvoice.number ? ` #${opts.sentInvoice.number}` : ""}, sent ${opts.sentInvoice.sentOn}.`;
  return `Billed on ${opts.firstName}’s ${opts.month} invoice.`;
}

export const CHARGE_LOCKED = "This charge is on a sent invoice. Change the invoice instead.";

// ---------------------------------------------------------------------------
// Monthly Billing
// ---------------------------------------------------------------------------

/** A row on Invoices › Monthly Billing (public.billing_months). */
export interface BillingMonth {
  month: string;
  drafts: number;
  draft_total_cents: Cents;
  sent: number;
  not_invoiced: number;
  current: boolean;
}

export interface MonthBillingLine {
  id: string;
  description: string;
  quantity: number;
  unit_price_cents: Cents;
  unit?: string | null;
  kind: string;
  taxable: boolean;
}

export interface MonthBillingInvoice {
  id: string;
  number: number | null;
  status: string;
  job_id: string;
  customer_id: string;
  customer: string;
  email: string | null;
  phone: string | null;
  total_cents: Cents;
  amount_paid_cents: Cents;
  sent_at: string | null;
  due_date: string | null;
  /** Why it didn't go by itself on the invoice day (a draft only). */
  auto_send_error?: string | null;
  lines: MonthBillingLine[];
}

/** A month's page (public.month_billing). */
export interface MonthBilling {
  month: string;
  invoices: MonthBillingInvoice[];
  not_invoiced: number;
  waiting: { date: string; customers: number }[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "October 2026" for "2026-10-01". */
export function billingMonthName(month: string, withYear = true): string {
  const [y, m] = month.split("-").map(Number);
  const name = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ][(m ?? 1) - 1];
  return withYear ? `${name} ${y}` : name!;
}

/** A Monthly Billing row's detail: "38 to send · $5,912.00 · 3 customers not invoiced yet". */
export function billingMonthDetail(m: BillingMonth): string {
  const parts: string[] = [];
  if (m.drafts > 0) parts.push(`${m.drafts} to send · ${formatCents(m.draft_total_cents)}`);
  if (m.not_invoiced > 0)
    parts.push(
      m.not_invoiced === 1
        ? "1 customer not invoiced yet"
        : `${m.not_invoiced} customers not invoiced yet`,
    );
  if (m.current) parts.push("so far");
  return parts.join(" · ");
}

/** How a draft will go when sent with Send All. */
export type SendRoute =
  { channel: "email"; to: string } | { channel: "text"; to: string } | { channel: "none" };

/** Email first; a text from the shop's number when there's no email and the shop texts. */
export function sendRoute(
  inv: { email: string | null; phone: string | null },
  texting: boolean,
): SendRoute {
  const email = inv.email?.trim();
  if (email && /^\S+@\S+\.\S+$/.test(email)) return { channel: "email", to: email };
  const phone = inv.phone?.trim();
  if (texting && phone && phone.replace(/\D/g, "").length >= 10)
    return { channel: "text", to: phone };
  return { channel: "none" };
}

export const NO_WAY_TO_SEND = "No email or mobile number";

/** A To Send row's "how it goes" line. */
export function sendRouteLabel(route: SendRoute): string {
  if (route.channel === "email") return route.to;
  if (route.channel === "text") return `Text ${route.to}`;
  return NO_WAY_TO_SEND;
}

/** A draft's lines in one short line: "Pool service · Replace skimmer basket · 1 more". */
export function linesSummary(lines: { description: string; kind?: string }[], shown = 2): string {
  const items = lines.filter((l) => l.kind !== "deposit_credit");
  if (items.length === 0) return "No lines yet";
  // "Pool service, October" reads as "Pool service"; "Replace skimmer basket, Oct 14" as its name.
  const names = items.map((l) => l.description.replace(/, [^,]*$/, ""));
  const head = names.slice(0, shown).join(" · ");
  return items.length > shown ? `${head} · ${items.length - shown} more` : head;
}

/** The page's subtitle: "38 to send · $5,912.00", or "All sent" when nothing waits. */
export function monthBillingSubtitle(b: MonthBilling): string {
  const drafts = b.invoices.filter((i) => i.status === "draft");
  if (drafts.length === 0) return b.invoices.length ? "All sent" : "Nothing to send yet";
  return `${drafts.length} to send · ${formatCents(drafts.reduce((s, i) => s + i.total_cents, 0))}`;
}

/** The not-invoiced card: "3 customers aren’t invoiced yet." with who waits for their day. */
export function notInvoicedText(
  b: MonthBilling,
  formatDate: (iso: string) => string,
): string | null {
  if (b.not_invoiced === 0) return null;
  const head =
    b.not_invoiced === 1
      ? "1 customer has visits not on an invoice yet."
      : `${b.not_invoiced} customers have visits not on an invoice yet.`;
  const waiting = b.waiting.reduce((n, w) => n + w.customers, 0);
  const waits =
    b.waiting.length === 1 && waiting === b.not_invoiced
      ? `${b.not_invoiced === 1 ? "It’s" : "They’re"} billed on their invoice day, ${formatDate(b.waiting[0]!.date)}.`
      : b.waiting
          .map(
            (w) =>
              `${w.customers === 1 ? "1 is" : `${w.customers} are`} billed on their invoice day, ${formatDate(w.date)}.`,
          )
          .join(" ");
  const now = waiting ? " Create Invoices drafts them now." : "";
  return waits ? `${head} ${waits}${now}` : head;
}

/** Send All's button: "Send 38 Invoices". */
export function sendAllLabel(n: number): string {
  return n === 1 ? "Send 1 Invoice" : `Send ${n} Invoices`;
}

export const SEND_ALL_FOOTER =
  "Each goes by email, or by text from your shop’s number when there’s no email. Customers without either stay here.";

/** Send All's alert. */
export function sendAllConfirm(
  routes: SendRoute[],
  monthName: string,
): { title: string; message: string } {
  const email = routes.filter((r) => r.channel === "email").length;
  const text = routes.filter((r) => r.channel === "text").length;
  const none = routes.length - email - text;
  const n = email + text;
  const how = [email ? `${email} by email` : null, text ? `${text} by text` : null]
    .filter(Boolean)
    .join(", ");
  const stays = none
    ? ` ${none === 1 ? "1 without an email or mobile number stays a draft" : `${none} without an email or mobile number stay drafts`}.`
    : "";
  return {
    title: n === 1 ? "Send 1 invoice?" : `Send ${n} invoices?`,
    message: `Each customer gets their ${monthName} invoice now: ${how}.${stays}`,
  };
}

/** After Send All: "Sent 38 invoices." or "Sent 36 invoices. 2 didn’t go." */
export function sendAllResult(sent: number, failed: number): string {
  const head = `Sent ${plural(sent, "invoice")}.`;
  return failed ? `${head} ${failed} didn’t go.` : head;
}

/** What Send All returns, on every platform (POST /api/invoices/month/{month}/send). */
export interface SendAllResult {
  sent: number;
  failed: { id: string; customer: string; reason: string }[];
  message: string;
}
