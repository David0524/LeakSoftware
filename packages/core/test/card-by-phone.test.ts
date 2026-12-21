import { describe, expect, it } from "vitest";
import { phoneCardCharge, phoneCardConsent } from "../src/card-by-phone";

describe("card by phone (owner, 2026-12-21)", () => {
  it("adds the shop's card fee to the balance", () => {
    expect(phoneCardCharge(16_400, 300)).toEqual({
      feeCents: 492,
      totalCents: 16_892,
      feeLabel: "Card Fee (3%)",
      button: "Charge $168.92",
    });
    expect(phoneCardCharge(16_400, 0)).toMatchObject({ feeCents: 0, button: "Charge $164.00" });
  });

  it("asks for the customer's permission to keep the card, with the fee when there is one", () => {
    expect(phoneCardConsent("Blue Wave", 0)).toBe(
      "Ask the customer first: “Do you authorize Blue Wave to save this card and charge it for your invoices when they’re sent, until you ask us to stop?”",
    );
    expect(phoneCardConsent("Blue Wave", 300)).toContain(
      "stop? Each card payment includes a 3% card fee.”",
    );
  });
});
