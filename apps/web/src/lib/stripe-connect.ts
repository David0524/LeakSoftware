// Connecting a shop's existing Stripe account (owner, 2026-12-03): shared by the action that
// opens Stripe's sign-in and the route Stripe sends the owner back to.

/** Holds "<state>.<company id>" for the trip to Stripe and back. */
export const CONNECT_STATE_COOKIE = "sd_stripe_connect";

/** What Settings › Payments says after the trip (?connect=…). */
export const CONNECT_RESULT = {
  connected: "Connected. Payments now go to the Stripe account you picked.",
  canceled: "Nothing changed. You didn’t pick a Stripe account.",
  taken:
    "That Stripe account is already connected to another Sundeck Pro shop. Pick a different one.",
  expired: "That took too long or was opened in another browser. Try again.",
  failed: "Couldn’t connect to Stripe. Try again shortly.",
} as const;

export type ConnectResult = keyof typeof CONNECT_RESULT;

export function connectResult(v: unknown): ConnectResult | null {
  return typeof v === "string" && v in CONNECT_RESULT ? (v as ConnectResult) : null;
}
