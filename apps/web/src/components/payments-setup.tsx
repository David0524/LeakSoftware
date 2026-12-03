"use client";

import { useActionState, useRef } from "react";
import { connectStripeAccount, setUpPayments } from "@/app/actions/quotes";
import type { FormState } from "@/app/actions/auth";
import { Button, Notice } from "./ui";
import { useConfirm } from "./sheet";
import { orOffline } from "@/lib/offline";

/** Make a Stripe account with Stripe's setup (or continue it). */
export function PaymentsSetupButton({
  label,
  kind = "primary",
}: {
  label: string;
  kind?: "primary" | "secondary";
}) {
  const [state, action, pending] = useActionState(
    orOffline(() => setUpPayments()),
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <Button type="submit" kind={kind} disabled={pending}>
        {pending ? "Opening Stripe…" : label}
      </Button>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
    </form>
  );
}

/**
 * Connect the Stripe account the shop already has (owner, 2026-12-03). With `change`, the shop
 * already takes payments, so it asks first: payments taken so far stay in the old account.
 */
export function ConnectStripeButton({
  label,
  kind = "primary",
  change = false,
}: {
  label: string;
  kind?: "primary" | "secondary";
  change?: boolean;
}) {
  const [confirm, confirmSheet] = useConfirm();
  const confirmed = useRef(false);
  const [state, action, pending] = useActionState<FormState, FormData>(
    orOffline(() => connectStripeAccount()),
    {},
  );
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={async (e) => {
        if (!change || confirmed.current) {
          confirmed.current = false;
          return;
        }
        e.preventDefault();
        const form = e.currentTarget;
        const ok = await confirm({
          title: "Use a different Stripe account?",
          message:
            "Payments you’ve already taken stay in your current Stripe account; refund them there. Customers who saved a card for autopay will need to save it again.",
          confirmLabel: "Choose Account",
        });
        if (!ok) return;
        confirmed.current = true;
        form.requestSubmit();
      }}
    >
      <Button type="submit" kind={kind} disabled={pending}>
        {pending ? "Opening Stripe…" : label}
      </Button>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      {confirmSheet}
    </form>
  );
}
