"use client";

import { useRouter } from "next/navigation";
import { use, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CardCvcElement,
  CardExpiryElement,
  CardNumberElement,
  Elements,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe, type StripeElementChangeEvent } from "@stripe/stripe-js";
import { CARD_BY_PHONE, formatCents, phoneCardCharge, phoneCardConsent } from "@leakbook/core";
import { openPhoneCard, sendPhoneCard } from "@/app/actions/phone-card";
import { NO_CONNECTION, whenOffline } from "@/lib/offline";
import type { PhoneCardEntry } from "@/server/phone-card";
import { Banner } from "./doc-ui";
import { SheetDone } from "./settings-forms";
import { Sheet } from "./sheet";
import { Button, FieldGroup, GROUP_ROW, GroupedField, GroupedSwitch, Grouped, Row } from "./ui";

// Card by phone (owner, 2026-12-21): the office types the card a customer reads out. The number,
// expiry and CVC are Stripe's own fields, drawn as rows of an iOS grouped form; ours are the ZIP
// and Save for Autopay. One form for the website's sheets and the apps' in-app browser.

type Part = "number" | "expires" | "cvc";

function StripeRow({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={GROUP_ROW}>
      <div className="flex min-h-11 items-center gap-3">
        <label htmlFor={id} className="block w-(--label-w) shrink-0">
          {label}
        </label>
        <div className="min-w-0 flex-1">{children(id)}</div>
      </div>
      {error ? <p className="pb-2.5 text-[0.9375rem] text-status-fail">{error}</p> : null}
    </div>
  );
}

function Form({ entry, onDone }: { entry: PhoneCardEntry; onDone: (message: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [errors, setErrors] = useState<Partial<Record<Part, string>>>({});
  const [complete, setComplete] = useState<Partial<Record<Part, boolean>>>({});
  const [zip, setZip] = useState("");
  const [save, setSave] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { invoice } = entry;
  const charge = invoice ? phoneCardCharge(invoice.balanceCents, entry.feeBps) : null;
  const keeps = !invoice || save;
  const ready =
    stripe && complete.number && complete.expires && complete.cvc && /^\d{5}$/.test(zip.trim());

  // Stripe's fields are its own frames: they can't inherit our type or colors, so they're told.
  const form = useRef<HTMLFormElement>(null);
  const [colors, setColors] = useState<{ text: string; hint: string; bad: string } | null>(null);
  useEffect(() => {
    if (!form.current) return;
    const read = (name: string) => {
      const probe = document.createElement("span");
      probe.className = name;
      form.current!.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
     
    setColors({
      text: read("text-text"),
      hint: read("text-placeholder"),
      bad: read("text-status-fail"),
    });
  }, []);
  const style = colors
    ? {
        base: {
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          fontSize: "17px",
          lineHeight: "44px",
          textAlign: "right" as const,
          color: colors.text,
          "::placeholder": { color: colors.hint },
        },
        invalid: { color: colors.bad },
      }
    : null;
  const changed = (part: Part) => (e: StripeElementChangeEvent) => {
    setErrors((x) => ({ ...x, [part]: e.error?.message }));
    setComplete((x) => ({ ...x, [part]: e.complete }));
  };

  async function submit() {
    const number = elements?.getElement(CardNumberElement);
    if (!stripe || !number || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const made = await stripe.createPaymentMethod({
        type: "card",
        card: number,
        billing_details: {
          name: entry.customer,
          address: { postal_code: zip.trim(), country: "US" },
        },
      });
      if (made.error) {
        setProblem(made.error.message ?? "Check the card and try again.");
        return;
      }
      const r = await whenOffline(
        sendPhoneCard(entry.pass, {
          paymentMethod: made.paymentMethod.id,
          save,
          totalCents: charge?.totalCents,
        }),
        {
          // The answer was lost, not necessarily the charge.
          error: invoice
            ? "The connection dropped. Look at the invoice before trying again, so the card isn’t charged twice."
            : NO_CONNECTION,
        },
      );
      if ("error" in r) setProblem(r.error);
      else onDone(r.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={form}
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {charge && invoice ? (
        <Grouped>
          <Row label="Customer" value={entry.customer} />
          <Row
            label={`Invoice${invoice.number ? ` #${invoice.number}` : ""}`}
            value={formatCents(invoice.balanceCents)}
          />
          {charge.feeCents ? (
            <Row label={charge.feeLabel} value={formatCents(charge.feeCents)} />
          ) : null}
          <Row
            label={<span className="font-semibold">Total</span>}
            value={
              <span className="font-semibold text-text">{formatCents(charge.totalCents)}</span>
            }
          />
        </Grouped>
      ) : (
        <Grouped>
          <Row label="Customer" value={entry.customer} />
        </Grouped>
      )}
      <div className="space-y-2">
        <FieldGroup labelWidth="7rem">
          <StripeRow label={CARD_BY_PHONE.number} error={errors.number}>
            {(id) =>
              style ? (
                <CardNumberElement
                  id={id}
                  onChange={changed("number")}
                  options={{ style, disableLink: true, showIcon: false }}
                />
              ) : null
            }
          </StripeRow>
          <StripeRow label={CARD_BY_PHONE.expires} error={errors.expires}>
            {(id) =>
              style ? (
                <CardExpiryElement id={id} onChange={changed("expires")} options={{ style }} />
              ) : null
            }
          </StripeRow>
          <StripeRow label={CARD_BY_PHONE.cvc} error={errors.cvc}>
            {(id) =>
              style ? (
                <CardCvcElement id={id} onChange={changed("cvc")} options={{ style }} />
              ) : null
            }
          </StripeRow>
          <GroupedField
            label={CARD_BY_PHONE.zip}
            inputMode="numeric"
            autoComplete="off"
            maxLength={5}
            placeholder="85201"
            value={zip}
            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
          />
        </FieldGroup>
        <p className="px-4 text-[0.9375rem] text-text-muted">
          {invoice ? "" : `${CARD_BY_PHONE.addNote} `}
          {CARD_BY_PHONE.secure}
        </p>
      </div>
      {invoice && entry.canSave ? (
        <FieldGroup>
          <GroupedSwitch
            label={CARD_BY_PHONE.saveForAutopay}
            checked={save}
            onChange={(e) => setSave(e.target.checked)}
          />
        </FieldGroup>
      ) : null}
      {keeps ? (
        <p className="px-4 text-[0.9375rem]">{phoneCardConsent(entry.shop, entry.feeBps)}</p>
      ) : null}
      {problem ? <Banner tone="error">{problem}</Banner> : null}
      <Button type="submit" disabled={!ready || busy} className="w-full">
        {busy
          ? charge
            ? CARD_BY_PHONE.charging
            : CARD_BY_PHONE.saving
          : (charge?.button ?? CARD_BY_PHONE.save)}
      </Button>
    </form>
  );
}

export function PhoneCardForm(props: { entry: PhoneCardEntry; onDone: (message: string) => void }) {
  const { publishableKey, account } = props.entry;
  const stripe = useMemo(
    () => loadStripe(publishableKey, { stripeAccount: account }),
    [publishableKey, account],
  );
  return (
    <Elements stripe={stripe}>
      <Form {...props} />
    </Elements>
  );
}

/** Opens the form for a customer or an invoice (asks the server for its pass first). */
function OpenPhoneCard({
  kind,
  id,
  onDone,
}: {
  kind: "customer" | "invoice";
  id: string;
  onDone: (message: string) => void;
}) {
  const [state, setState] = useState<{ entry: PhoneCardEntry } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    void whenOffline(openPhoneCard({ kind, id }), { error: NO_CONNECTION }).then((r) => {
      if (live) setState(r);
    });
    return () => {
      live = false;
    };
  }, [kind, id]);
  if (!state) return <p className="px-4 text-text-muted">Opening the card form…</p>;
  if ("error" in state) return <Banner tone="error">{state.error}</Banner>;
  return <PhoneCardForm entry={state.entry} onDone={onDone} />;
}

/** Add Card by Phone's sheet on the customer page; saving closes it with the page's notice. */
export function AddPhoneCard({ customerId }: { customerId: string }) {
  const done = use(SheetDone);
  const router = useRouter();
  return (
    <OpenPhoneCard
      kind="customer"
      id={customerId}
      onDone={(message) => {
        done?.(message);
        router.refresh();
      }}
    />
  );
}

/**
 * Take Card by Phone on an invoice with something owed (owners and admins). `onTaken` gets what
 * happened: the paid invoice stops offering this button, so the message is the caller's to keep.
 */
export function TakePhoneCard({
  invoiceId,
  onTaken,
}: {
  invoiceId: string;
  onTaken: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button type="button" kind="secondary" onClick={() => setOpen(true)}>
        {CARD_BY_PHONE.take}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={CARD_BY_PHONE.take}>
        <OpenPhoneCard
          kind="invoice"
          id={invoiceId}
          onDone={(message) => {
            setOpen(false);
            onTaken(message);
            router.refresh();
          }}
        />
      </Sheet>
    </>
  );
}

/** The whole page in the apps' in-app browser: the form, then what happened. */
export function PhoneCardPage({ entry }: { entry: PhoneCardEntry }) {
  const [message, setMessage] = useState<string | null>(null);
  if (message) return <Banner tone="success">{message} You can close this page.</Banner>;
  return <PhoneCardForm entry={entry} onDone={setMessage} />;
}
