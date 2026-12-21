"use server";

import { getOffice } from "@/lib/auth";
import { siteOrigin } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";
import { failureMessage } from "@/server/failures";
import { startPhoneCard, submitPhoneCard, type PhoneCardEntry } from "@/server/phone-card";
import { PaymentsNotConfigured } from "@/server/stripe";

// Card by phone (owner, 2026-12-21). The office opens the form here; the apps ask
// /api/card-entry for a link to the same form. Both send it with sendPhoneCard, which goes by
// the form's pass, since the apps' in-app browser isn't signed in.

const say = (e: unknown) => (e instanceof PaymentsNotConfigured ? e.message : failureMessage(e));

export async function openPhoneCard(target: {
  kind: "customer" | "invoice";
  id: string;
}): Promise<{ entry: PhoneCardEntry } | { error: string }> {
  const office = await getOffice();
  if (!office.isManager) return { error: "Only owners and admins can take a card by phone." };
  try {
    return {
      entry: await startPhoneCard(await createClient(), {
        kind: target.kind === "invoice" ? "invoice" : "customer",
        id: String(target.id),
      }),
    };
  } catch (e) {
    return { error: say(e) };
  }
}

export async function sendPhoneCard(
  pass: string,
  input: { paymentMethod: string; save?: boolean; totalCents?: number },
): Promise<{ message: string } | { error: string }> {
  try {
    // No revalidatePath: it would draw the in-app page again, whose invoice is now paid, over the
    // answer. The office's form refreshes its own page.
    return await submitPhoneCard(
      String(pass),
      {
        paymentMethod: String(input.paymentMethod),
        save: input.save === true,
        totalCents: Number(input.totalCents ?? 0),
      },
      await siteOrigin(),
    );
  } catch (e) {
    return { error: say(e) };
  }
}
