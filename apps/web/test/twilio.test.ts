import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendText,
  subaccountAuth,
  searchNumbers,
  twilioSignature,
  validTwilioRequest,
  xml,
} from "../src/server/twilio";

// Twilio over its REST API (company texting, owner 2026-10-16).

const PARAMS = {
  CallSid: "CA1234567890ABCDE",
  Caller: "+12349013030",
  Digits: "1234",
  From: "+12349013030",
  To: "+18005551212",
};
const URL = "https://mycompany.com/myapp.php?foo=1&bar=2";

describe("webhook signatures", () => {
  beforeEach(() => vi.stubEnv("TWILIO_AUTH_TOKEN", "12345"));
  afterEach(() => vi.unstubAllEnvs());

  it("match Twilio's own example", async () => {
    expect(twilioSignature(URL, PARAMS)).toBe("0/KCTR6DLpKmkAf8muzZqo1nDgQ=");
    expect(await validTwilioRequest(URL, PARAMS, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=")).toBe(true);
  });

  it("refuse a changed parameter, a missing signature, or a server without a token", async () => {
    expect(
      await validTwilioRequest(URL, { ...PARAMS, Digits: "9" }, "0/KCTR6DLpKmkAf8muzZqo1nDgQ="),
    ).toBe(false);
    expect(await validTwilioRequest(URL, PARAMS, null)).toBe(false);
    // Signed by another account: only a Sundeck Pro subaccount's own token is tried (Twilio
    // answers for those only), and an account id that isn't one is refused without asking.
    expect(await validTwilioRequest(URL, { ...PARAMS, AccountSid: "not-an-account" }, "x")).toBe(
      false,
    );
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    expect(await validTwilioRequest(URL, PARAMS, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=")).toBe(false);
  });
});

describe("without a Twilio account (demo)", () => {
  beforeEach(() => vi.stubEnv("TWILIO_ACCOUNT_SID", ""));
  afterEach(() => vi.unstubAllEnvs());

  it("saves texts as sent without sending them", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const sent = await sendText({ from: "+16025550111", to: "+16025550142", body: "Hi" });
    expect(sent.status).toBe("sent");
    expect(sent.sid).toMatch(/^demo-/);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it("offers made-up 555-01xx numbers in the area code", async () => {
    const numbers = await searchNumbers("602");
    expect(numbers.map((n) => n.number)).toEqual(["+16025550111", "+16025550123", "+16025550147"]);
    await expect(searchNumbers("12")).rejects.toThrow("3-digit area code");
  });
});

it("escapes text for TwiML", () => {
  expect(xml(`Pool & Spa <"Joe's">`)).toBe("Pool &#38; Spa &#60;&#34;Joe&#39;s&#34;&#62;");
});

it("reads a subaccount's credentials as JSON from Twilio", async () => {
  vi.stubEnv("TWILIO_ACCOUNT_SID", "AC_main");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "main");
  // Twilio answers in XML unless the address ends in .json (2026-12-01: the server restarted,
  // read no token, and Trust Hub refused Southern Nevada's resubmission).
  const fetch = vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith("/Accounts/AC_fresh.json")
      ? Response.json({ auth_token: "tok_fresh" })
      : new Response("<TwilioResponse/>", { headers: { "content-type": "application/xml" } }),
  );
  vi.stubGlobal("fetch", fetch);
  expect(await subaccountAuth("AC_fresh")).toEqual({ sid: "AC_fresh", token: "tok_fresh" });
  await expect(subaccountAuth("AC_other")).rejects.toThrow("no credentials");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
