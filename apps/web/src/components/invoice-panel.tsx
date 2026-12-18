"use client";

import { useActionState, useState, useTransition } from "react";
import {
  INVOICE_STATUS_LABELS,
  SEND_RECEIPT,
  canRecordPayment,
  canRefund,
  canSendReceipt,
  formatCents,
  latestReceiptPayment,
  parseDollars,
  cardFeeText,
  paymentMethodLabel,
  receiptSummary,
  refundedText,
  invoiceBalance,
  invoiceTotals,
  lineTotal,
  type SavedMethod,
  ON_FILE_NOTE,
} from "@leakbook/core";
import {
  addInvoiceLine,
  createInvoiceAction,
  removeInvoiceLine,
  saveInvoiceDetails,
  sendInvoiceAction,
  voidInvoiceAction,
} from "@/app/actions/invoices";
import type { InvoiceRow } from "@/lib/data";
import {
  CopyLink,
  SField,
  SSwitch,
  STextArea,
  SettingsFields,
  SettingsForm,
} from "./settings-forms";
import { Button, Field, Notice } from "./ui";

/**
 * Fields inside the invoice's card sit in a gray well, white grouped rows on it, as the quote's
 * lines (owner, 2026-12-18: fields are iOS grouped rows).
 */
const WELL = "well p-3";
import { Draft } from "./draft-keeper";
import { InvoiceAutopay } from "./autopay";
import { RefundPayment } from "./refund-sheet";
import { orOffline } from "@/lib/offline";
import {
  RecordPaymentFields,
  SendReceiptSheet,
  recordPayment,
  type ReceiptContact,
} from "./payment-receipt";
const PAYMENT_STATUS: Record<string, string> = {
  pending: "processing",
  succeeded: "received",
  failed: "failed",
  refunded: "refunded",
};

const dollars = (cents: number) => (cents / 100).toFixed(2);

function Totals({
  t,
  paid,
}: {
  t: {
    subtotal_cents: number;
    discount_cents: number;
    tax_cents: number;
    credit_cents: number;
    total_cents: number;
  };
  paid?: number;
}) {
  const row = (label: string, value: string, strong = false) => (
    <div className={strong ? "flex justify-between font-bold" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl className="mt-3 space-y-1 border-t-[0.5px] border-separator pt-3 text-[0.9375rem]">
      {row("Subtotal", formatCents(t.subtotal_cents))}
      {t.discount_cents > 0 ? row("Discount", `−${formatCents(t.discount_cents)}`) : null}
      {t.tax_cents > 0 ? row("Tax", formatCents(t.tax_cents)) : null}
      {t.credit_cents > 0 ? row("Deposit paid", `−${formatCents(t.credit_cents)}`) : null}
      {row("Total", formatCents(t.total_cents), true)}
      {paid !== undefined ? row("Paid", formatCents(paid)) : null}
      {paid !== undefined
        ? row(
            "Balance due",
            formatCents(invoiceBalance({ total_cents: t.total_cents, amount_paid_cents: paid })),
            true,
          )
        : null}
    </dl>
  );
}

function RemoveLine({ line, jobId }: { line: string; jobId: string }) {
  const [state, action, pending] = useActionState(orOffline(removeInvoiceLine), {});
  return (
    <form action={action}>
      <input type="hidden" name="line" value={line} />
      <input type="hidden" name="job" value={jobId} />
      <Button type="submit" kind="quiet" disabled={pending} aria-label="Remove line">
        Remove
      </Button>
      {state.error ? <span className="text-status-fail">{state.error}</span> : null}
    </form>
  );
}

/** Make the job's invoice. */
export function CreateInvoice({ jobId, hint }: { jobId: string; hint: string }) {
  return (
    <SettingsForm action={createInvoiceAction} submit="Create Invoice">
      <input type="hidden" name="job" value={jobId} />
      <p className="text-text-muted">{hint}</p>
    </SettingsForm>
  );
}

/** One invoice on the office job page: draft editing and sending, then payments and void. */
export function InvoicePanel({
  invoice,
  jobId,
  origin,
  taxRateBps,
  customerEmail,
  customerPhone = null,
  texting = false,
  emailReady,
  isOwner,
  role,
  autopay = null,
  onFile = false,
}: {
  invoice: InvoiceRow;
  jobId: string;
  origin: string;
  taxRateBps: number;
  customerEmail: string | null;
  customerPhone?: string | null;
  /**
   * Without Text and Call Customers (owner, 2026-11-23): no address fields; invoices and
   * receipts go to what's on file.
   */
  onFile?: boolean;
  /** The shop has a working company number, so receipts can be texted. */
  texting?: boolean;
  emailReady: boolean;
  /** Owners and admins: void and edit. */
  isOwner: boolean;
  /** The person's role: anyone on the team records payments (owner, 2026-10-22). */
  role: string;
  /**
   * Autopay (docs/design/2026-11-16-autopay.md): the customer's saved method, the shop's card
   * fee, and the customer's name, for Charge Card on File (owners and admins).
   */
  autopay?: { method: SavedMethod | null; feeBps: number; customer: string } | null;
}) {
  const [sendState, sendAction, sending] = useActionState(orOffline(sendInvoiceAction), {});
  const [refundMessage, setRefundMessage] = useState<string | null>(null);
  const draft = invoice.status === "draft";
  const live = invoice.lines.filter((l) => l.kind === "item");
  const totals = draft ? invoiceTotals(invoice.lines, invoice.discount_cents, taxRateBps) : invoice;
  const link = sendState.link ?? (invoice.token ? `${origin}/i/${invoice.token}` : null);
  const balance = invoiceBalance(invoice);
  const hasPayments = invoice.payments.some(
    (p) => p.status === "succeeded" || p.status === "pending",
  );
  // A submit button's name/value is not passed to a formAction, so each one sets its channel.
  const sendVia = (form: FormData, channel: "email" | "link") => {
    form.set("channel", channel);
    sendAction(form);
  };

  return (
    <section aria-labelledby={`invoice-${invoice.id}`} className="card p-5" data-testid="invoice">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id={`invoice-${invoice.id}`} className="font-display text-xl font-bold">
          Invoice{invoice.number ? ` #${invoice.number}` : ""} ·{" "}
          {INVOICE_STATUS_LABELS[invoice.status]}
        </h3>
        <p className="text-xl font-semibold tabular-nums">{formatCents(totals.total_cents)}</p>
      </div>

      <ul className="mt-3 divide-y-[0.5px] divide-separator">
        {invoice.lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2">
            <span>
              {l.description}
              {l.quantity !== 1 ? ` × ${l.quantity}` : ""}
              {l.kind === "item" && !l.taxable && taxRateBps > 0 ? (
                <span className="text-[0.9375rem] text-text-muted"> · no tax</span>
              ) : null}
            </span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{formatCents(lineTotal(l))}</span>
              {draft && l.kind === "item" ? <RemoveLine line={l.id} jobId={jobId} /> : null}
            </span>
          </li>
        ))}
      </ul>
      <Totals t={totals} paid={draft ? undefined : invoice.amount_paid_cents} />

      {draft ? (
        <div className="mt-5 space-y-6">
          <div>
            <h4 className="mb-2 font-display text-lg font-bold">Add a Line</h4>
            <Draft form="invoice-line" id={invoice.id}>
              <SettingsForm action={addInvoiceLine} submit="Add Line">
                <input type="hidden" name="invoice" value={invoice.id} />
                <input type="hidden" name="job" value={jobId} />
                <input type="hidden" name="sort" value={String(live.length + 1)} />
                <div className={WELL}>
                  <SettingsFields labelWidth="auto">
                    <SField label="Description" name="description" />
                    <SField label="Quantity" name="quantity" inputMode="decimal" defaultValue="1" />
                    <SField label="Price ($)" name="price" inputMode="decimal" />
                    <SSwitch name="taxable" label="Taxable" defaultChecked />
                  </SettingsFields>
                </div>
              </SettingsForm>
            </Draft>
          </div>
          <div>
            <h4 className="mb-2 font-display text-lg font-bold">Details</h4>
            <Draft form="invoice-details" id={invoice.id}>
              <SettingsForm action={saveInvoiceDetails}>
                <input type="hidden" name="invoice" value={invoice.id} />
                <input type="hidden" name="job" value={jobId} />
                <div className={WELL}>
                  <SettingsFields labelWidth="auto">
                    <SField
                      label="Discount ($)"
                      name="discount"
                      inputMode="decimal"
                      defaultValue={invoice.discount_cents ? dollars(invoice.discount_cents) : ""}
                    />
                    <SField
                      label="Due date"
                      name="due_date"
                      type="date"
                      defaultValue={invoice.due_date ?? ""}
                      hint="Empty: due on receipt."
                    />
                    <STextArea
                      label="Note to the customer"
                      name="notes"
                      defaultValue={invoice.notes ?? ""}
                    />
                  </SettingsFields>
                </div>
              </SettingsForm>
            </Draft>
          </div>
          <form action={(f) => sendVia(f, "email")} className="space-y-3">
            <h4 className="font-display text-lg font-bold">Send</h4>
            <input type="hidden" name="invoice" value={invoice.id} />
            <input type="hidden" name="job" value={jobId} />
            {onFile ? (
              <p className="text-[0.9375rem] text-text-muted">{ON_FILE_NOTE}</p>
            ) : (
              <div className={WELL}>
                <Field
                  label="Customer email"
                  name="to"
                  type="email"
                  defaultValue={customerEmail ?? ""}
                  hint={
                    emailReady
                      ? "Their other emails get it too."
                      : "Email isn’t set up yet. Send without email and text the link."
                  }
                />
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={sending || !emailReady}>
                {sending ? "Sending…" : "Send by Email"}
              </Button>
              <Button
                type="submit"
                kind="secondary"
                disabled={sending}
                formAction={(f) => sendVia(f, "link")}
              >
                Send Without Email
              </Button>
            </div>
            <p className="text-[0.9375rem] text-text-muted">Sending locks the invoice.</p>
          </form>
          <SettingsForm
            action={voidInvoiceAction}
            submit="Delete Draft"
            danger
            confirm="Delete this draft invoice?"
          >
            <input type="hidden" name="invoice" value={invoice.id} />
            <input type="hidden" name="job" value={jobId} />
          </SettingsForm>
        </div>
      ) : null}

      {sendState.error ? (
        <div className="mt-3">
          <Notice tone="error">{sendState.error}</Notice>
        </div>
      ) : null}
      {sendState.message ? (
        <div className="mt-3">
          <Notice tone="success">{sendState.message}</Notice>
        </div>
      ) : null}

      {!draft ? (
        <div className="mt-4 space-y-4">
          {invoice.payments.length ? (
            <ul className="space-y-1 text-[0.9375rem]">
              {invoice.payments.map((p) => {
                const refunded = refundedText(p);
                const fee = cardFeeText(p);
                return (
                  <li key={p.id} className="flex min-h-11 items-center justify-between gap-3">
                    <span>
                      {formatCents(p.amount_cents)} ·{" "}
                      {paymentMethodLabel(p.method, p.check_number, "office")} ·{" "}
                      {PAYMENT_STATUS[p.status] ?? p.status}
                      {p.paid_at
                        ? ` · ${new Date(p.paid_at).toLocaleDateString("en-US", { dateStyle: "medium" })}`
                        : ""}
                      {fee ? ` · ${fee}` : ""}
                      {refunded ? ` · ${refunded}` : ""}
                    </span>
                    {canRefund(role, invoice, p) ? (
                      <RefundPayment
                        payment={p}
                        invoiceId={invoice.id}
                        jobId={jobId}
                        onDone={setRefundMessage}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {refundMessage ? <Notice tone="success">{refundMessage}</Notice> : null}
          <InvoiceAutopay
            invoice={invoice}
            jobId={jobId}
            method={autopay?.method ?? null}
            balanceCents={balance}
            feeBps={autopay?.feeBps ?? 0}
            customer={autopay?.customer ?? "The customer"}
            canCharge={isOwner && !!autopay}
          />
          {link && invoice.status !== "void" ? <CopyLink url={link} label="Customer link" /> : null}
          <InvoiceReceipts
            invoice={invoice}
            jobId={jobId}
            balance={balance}
            canRecord={canRecordPayment(role, invoice)}
            contact={{ email: customerEmail, phone: customerPhone, texting, onFile }}
          />
          {isOwner && !hasPayments && invoice.status !== "void" ? (
            <SettingsForm
              action={voidInvoiceAction}
              submit="Void Invoice"
              danger
              confirm="Void this invoice? The customer's link will show it as void."
            >
              <input type="hidden" name="invoice" value={invoice.id} />
              <input type="hidden" name="job" value={jobId} />
            </SettingsForm>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Record Payment (anyone on the team, techs too, while something is owed; owner, 2026-10-22) and
 * Send Receipt (2026-10-22): recording
 * opens Send Receipt for that payment; an invoice with a payment received can send one again.
 */
function InvoiceReceipts({
  invoice,
  jobId,
  balance,
  canRecord,
  contact,
}: {
  invoice: InvoiceRow;
  jobId: string;
  balance: number;
  canRecord: boolean;
  contact: ReceiptContact;
}) {
  const [errors, setErrors] = useState<Record<string, string> | undefined>();
  const [pending, start] = useTransition();
  // The sheet: the payment just recorded (with the invoice's status after it), or the latest.
  const [sheet, setSheet] = useState<{
    paymentId: string | null;
    status: string | null;
    /** What was just recorded, until the page has the payment. */
    summary?: string;
  } | null>(null);
  // Form fields reset after a payment by remounting them.
  const [round, setRound] = useState(0);
  const payment = sheet?.paymentId
    ? invoice.payments.find((p) => p.id === sheet.paymentId)
    : latestReceiptPayment(invoice.payments);
  const canSend = canSendReceipt(invoice, invoice.payments);
  return (
    <>
      {canRecord ? (
        <form
          key={round}
          className="space-y-4"
          data-testid="record-payment"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            start(async () => {
              const r = await recordPayment(form);
              if ("errors" in r) return setErrors(r.errors);
              setErrors(undefined);
              setRound((n) => n + 1);
              const amount = parseDollars(String(form.get("amount") ?? "")) ?? 0;
              setSheet({
                paymentId: r.recorded.paymentId,
                status: r.recorded.status,
                summary: receiptSummary(
                  {
                    amount_cents: amount,
                    method: String(form.get("method") ?? "other"),
                    check_number: String(form.get("check_number") ?? "") || null,
                  },
                  {
                    total_cents: invoice.total_cents,
                    amount_paid_cents: invoice.amount_paid_cents + amount,
                  },
                ),
              });
            });
          }}
        >
          <input type="hidden" name="invoice" value={invoice.id} />
          <input type="hidden" name="job" value={jobId} />
          <div className={WELL}>
            <RecordPaymentFields balance={balance} errors={errors} />
          </div>
          <Button type="submit" kind="secondary" disabled={pending}>
            {pending ? "Saving…" : "Record Payment"}
          </Button>
        </form>
      ) : null}
      {canSend ? (
        <Button
          type="button"
          kind="secondary"
          onClick={() => setSheet({ paymentId: null, status: null })}
        >
          {SEND_RECEIPT}
        </Button>
      ) : null}
      {sheet ? (
        <SendReceiptSheet
          invoiceId={invoice.id}
          jobId={jobId}
          paymentId={sheet.paymentId ?? payment?.id ?? null}
          summary={sheet.summary ?? (payment ? receiptSummary(payment, invoice) : "")}
          justRecorded={sheet.status}
          contact={contact}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );
}
