import type { Metadata } from "next";
import { Suspense } from "react";
import { CARD_BY_PHONE } from "@leakbook/core";
import { Banner } from "@/components/doc-ui";
import { PhoneCardPage } from "@/components/phone-card";
import { failureMessage } from "@/server/failures";
import { phoneCardEntry, type PhoneCardEntry } from "@/server/phone-card";
import { PaymentsNotConfigured } from "@/server/stripe";

export const metadata: Metadata = {
  title: "Card by Phone",
  robots: { index: false },
  referrer: "no-referrer",
};

/**
 * Card by phone in the apps' in-app browser (owner, 2026-12-21): no sign-in, only the pass
 * /api/card-entry gave an owner or admin, good for 30 minutes.
 */
export default function CardByPhonePage({ params }: PageProps<"/in-app/card/[pass]">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 p-4">
      <Suspense fallback={<p className="text-text-muted">Opening the card form…</p>}>
        <Entry params={params} />
      </Suspense>
    </main>
  );
}

async function Entry({ params }: Pick<PageProps<"/in-app/card/[pass]">, "params">) {
  const { pass } = await params;
  let entry: PhoneCardEntry | null = null;
  let error = "";
  try {
    entry = await phoneCardEntry(decodeURIComponent(pass));
  } catch (e) {
    error = e instanceof PaymentsNotConfigured ? e.message : failureMessage(e);
  }
  return (
    <>
      <h1 className="mb-4 font-display text-3xl font-bold">
        {entry?.kind === "customer" ? CARD_BY_PHONE.add : CARD_BY_PHONE.take}
      </h1>
      {entry ? <PhoneCardPage entry={entry} /> : <Banner tone="error">{error}</Banner>}
    </>
  );
}
