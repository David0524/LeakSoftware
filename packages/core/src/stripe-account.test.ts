import { describe, expect, it } from "vitest";
import { STRIPE_ACCOUNT_TEXT, stripeAccountFooter, stripeAccountRows } from "./stripe-account";

describe("stripe account rows", () => {
  it("shows the name, email, and account ID", () => {
    const a = { id: "acct_1", email: "shop@x.test", name: "All In Pool Solutions" };
    expect(stripeAccountRows(a)).toEqual([
      { label: "Name", value: "All In Pool Solutions" },
      { label: "Email", value: "shop@x.test" },
      { label: "Account ID", value: "acct_1" },
    ]);
    expect(stripeAccountFooter(a)).toBe(STRIPE_ACCOUNT_TEXT.footer);
  });

  it("leaves out what Stripe didn't give", () => {
    const a = { id: "acct_1", email: null, name: null };
    expect(stripeAccountRows(a)).toEqual([{ label: "Account ID", value: "acct_1" }]);
    expect(stripeAccountFooter(a)).toBe(STRIPE_ACCOUNT_TEXT.footerNoEmail);
  });
});
