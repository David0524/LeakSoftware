import { bpsToPercent, cardFeeCents } from "./settings";
import { formatCents } from "./money";

/**
 * Card by phone (owner, 2026-12-21: "Add a way to manually add a customer's credit card to auto
 * pay and to pay an invoice. As if they wanted to pay via phone"): an owner or admin types the
 * card the customer reads out, to save it for autopay or to pay an invoice now. The card fields
 * are Stripe's, so the number never reaches Sundeck Pro.
 */
export const CARD_BY_PHONE = {
  /** The customer page's Autopay group. */
  add: "Add Card by Phone",
  /** An invoice with something owed. */
  take: "Take Card by Phone",
  number: "Card Number",
  expires: "Expires",
  cvc: "CVC",
  zip: "ZIP Code",
  save: "Save Card",
  saving: "Saving…",
  charging: "Charging…",
  saveForAutopay: "Save for Autopay",
  /** Under the card's fields. */
  secure: "The card goes straight to Stripe. Sundeck Pro never sees or keeps the number.",
  addNote: "Nothing is charged now.",
} as const;

/** What to ask the customer before saving their card over the phone. */
export function phoneCardConsent(shop: string, feeBps: number): string {
  const fee = feeBps ? ` Each card payment includes a ${bpsToPercent(feeBps)}% card fee.` : "";
  return `Ask the customer first: “Do you authorize ${shop} to save this card and charge it for your invoices when they’re sent, until you ask us to stop?${fee}”`;
}

/** An invoice's balance, the shop's card fee on it, and what the card is charged. */
export function phoneCardCharge(
  balanceCents: number,
  feeBps: number,
): { feeCents: number; totalCents: number; feeLabel: string; button: string } {
  const feeCents = cardFeeCents(balanceCents, feeBps);
  const totalCents = balanceCents + feeCents;
  return {
    feeCents,
    totalCents,
    feeLabel: `Card Fee (${bpsToPercent(feeBps)}%)`,
    button: `Charge ${formatCents(totalCents)}`,
  };
}
