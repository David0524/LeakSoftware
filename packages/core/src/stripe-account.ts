/**
 * Settings › Payments and Deposits › Stripe Account (owner, 2026-12-01): which Stripe account the
 * shop's payments go to. Set Up Payments makes a new Stripe account, so a shop that already had
 * one can't find Sundeck Pro's payments in the account it signs in to. Same words on the website
 * (which the iPhone app shows) and the Android app.
 */

export interface StripeAccountInfo {
  id: string;
  email: string | null;
  name: string | null;
}

export const STRIPE_ACCOUNT_TEXT = {
  title: "Stripe Account",
  name: "Name",
  email: "Email",
  id: "Account ID",
  footer:
    "Customer payments go to this Stripe account. To see them, sign in to Stripe with this email. If you have another Stripe account, switch accounts at the top left in Stripe. To sign in with a different email, add it in Stripe under Settings › Team and security.",
  footerNoEmail:
    "Customer payments go to this Stripe account. To see them, sign in to Stripe with the email you used when you set up payments.",
} as const;

/** The rows to show, label then value; the email and name only when Stripe gave them. */
export function stripeAccountRows(a: StripeAccountInfo): { label: string; value: string }[] {
  const t = STRIPE_ACCOUNT_TEXT;
  return [
    ...(a.name ? [{ label: t.name, value: a.name }] : []),
    ...(a.email ? [{ label: t.email, value: a.email }] : []),
    { label: t.id, value: a.id },
  ];
}

export function stripeAccountFooter(a: StripeAccountInfo): string {
  return a.email ? STRIPE_ACCOUNT_TEXT.footer : STRIPE_ACCOUNT_TEXT.footerNoEmail;
}
