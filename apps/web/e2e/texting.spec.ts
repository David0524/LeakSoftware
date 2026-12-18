import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { E2E_TWILIO_TOKEN, adminClient } from "./backend";
import { OWNER, RUN, signIn } from "./helpers";

// Company texting and calls (owner, 2026-10-16): the shop takes a number, a customer texts it
// and calls it, and the team answers from the shared inbox. Twilio's webhooks are signed here
// with the started app's auth token; with no Twilio account the app sends nothing (demo mode).

const BASE = `http://localhost:3200`;

/** Twilio's signature: HMAC-SHA1 of the URL and the sorted parameters, in base64. */
function sign(url: string, params: Record<string, string>) {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("");
  return createHmac("sha1", E2E_TWILIO_TOKEN).update(data).digest("base64");
}

function twilio(request: APIRequestContext, path: string, params: Record<string, string>) {
  return request.post(path, {
    form: params,
    headers: { "x-twilio-signature": sign(`${BASE}${path}`, params) },
  });
}

test("customers text and call the company number, and the team answers", async ({
  page,
  request,
}) => {
  test.skip(
    !adminClient() || !!process.env.E2E_BASE_URL,
    "Needs SUPABASE_SERVICE_ROLE_KEY and the started app (CI runs it against Supabase in Docker).",
  );
  test.setTimeout(180_000);
  const admin = adminClient()!;
  // A made-up customer number (555-01xx is reserved for fiction) from 555-0157 to 555-0176,
  // a block no seed or test uses. A sample customer's number (Sam Sample 555-0123, the demo
  // routes 555-0150 to 555-0156) would show in the list by name, and the list check below
  // looks for the number.
  const customer = `+148055501${57 + Math.floor(Math.random() * 20)}`;

  // The owner gets a local number: picks one, then enters the business details phone
  // companies review (texting registration, 2026-11-27). Without Twilio it's ready at once.
  await signIn(page, OWNER, "/settings/phone");
  await page.getByRole("radio", { name: /Get a Local Number/ }).click();
  await page.getByLabel("Area code").fill("602");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page
    .getByRole("radio", { name: /\(602\)/ })
    .first()
    .click();
  const form = page.locator("form", { has: page.getByRole("button", { name: "Register Number" }) });
  for (const [label, value] of [
    ["Legal name", "Test Pools LLC"],
    ["EIN", "12-3456789"],
    ["Street", "123 Main St"],
    ["City", "Phoenix"],
    ["State", "AZ"],
    ["ZIP code", "85004"],
    ["Website", "testpools.example.com"],
    ["First name", "Alex"],
    ["Last name", "Rivera"],
    ["Job title", "Owner"],
    ["Email", "alex@testpools.example.com"],
    ["Mobile", "(602) 555-0100"],
  ])
    await form.getByLabel(label, { exact: true }).fill(value);
  await form.getByRole("button", { name: "Register Number" }).click();
  await expect(page.getByText("Working. Texts and calls show up in Messages.")).toBeVisible();
  const { data: line } = await admin
    .from("phone_line")
    .select("id, number")
    .eq("status", "active")
    .like("number", "+1602555%")
    .single();
  expect(line).toBeTruthy();

  try {
    // Texts go to US and Canadian numbers only, so nobody runs up international charges.
    await page.goto("/messages/new");
    await page.getByLabel("To", { exact: true }).fill("+44 7700 900123");
    await page.getByRole("textbox", { name: "Message" }).fill("Hello");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Sundeck Pro texts US and Canadian numbers only.")).toBeVisible();

    // Only Twilio can post to the webhooks.
    const forged = await request.post("/api/twilio/sms", {
      form: { From: customer, To: line!.number, Body: "hi" },
      headers: { "x-twilio-signature": "forged" },
    });
    expect(forged.status()).toBe(403);

    // A customer texts the shop.
    const text = await twilio(request, "/api/twilio/sms", {
      MessageSid: `SM${RUN}`,
      From: customer,
      To: line!.number,
      Body: `Is the tech still coming today? ${RUN}`,
      NumMedia: "0",
    });
    expect(text.status()).toBe(200);
    expect(await text.text()).toContain("<Response>");

    // The team sees it and answers from the company number. On a computer, Messages opens the
    // newest conversation beside the list (owner, 2026-10-16).
    await page.goto("/messages");
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]+$/);
    // The thread list beside it previews the latest message, so look inside the conversation.
    const thread = page.getByRole("region", { name: /^Conversation with / });
    await expect(thread.getByText(`Is the tech still coming today? ${RUN}`)).toBeVisible();
    await page.getByRole("textbox", { name: "Message" }).fill(`Yes, about 20 minutes out. ${RUN}`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thread.getByText(`Yes, about 20 minutes out. ${RUN}`)).toBeVisible();
    await expect(thread.getByText(/· Sent ·/)).toBeVisible();

    // Their reply shows while the conversation is open, without a reload: the page asks for a
    // small fingerprint every 10 seconds and fetches itself again when it changes (2026-12-18).
    await twilio(request, "/api/twilio/sms", {
      MessageSid: `SM${RUN}live`,
      From: customer,
      To: line!.number,
      Body: `Thanks, see you soon. ${RUN}`,
      NumMedia: "0",
    });
    await expect(thread.getByText(`Thanks, see you soon. ${RUN}`)).toBeVisible({
      timeout: 25_000,
    });

    // They call; nobody's phone is set up to ring, so it goes to voicemail.
    const call = await twilio(request, "/api/twilio/voice", {
      CallSid: `CA${RUN}`,
      From: customer,
      To: line!.number,
    });
    expect(await call.text()).toContain("<Record");
    expect(
      (
        await twilio(request, "/api/twilio/recording", {
          CallSid: `CA${RUN}`,
          RecordingSid: `RE${RUN}`,
          RecordingStatus: "completed",
          RecordingDuration: "14",
        })
      ).status(),
    ).toBe(204);
    await twilio(request, "/api/twilio/transcription", {
      CallSid: `CA${RUN}`,
      TranscriptionStatus: "completed",
      TranscriptionText: "Call me back about the gate code.",
    });
    await page.reload();
    await expect(thread.getByText(/Voicemail · 14 sec/)).toBeVisible();
    await expect(thread.getByText("“Call me back about the gate code.”")).toBeVisible();

    // STOP turns texts off for that customer.
    await twilio(request, "/api/twilio/sms", {
      MessageSid: `SM${RUN}stop`,
      From: customer,
      To: line!.number,
      Body: "STOP",
      NumMedia: "0",
    });
    await page.reload();
    await expect(thread.getByText(/replied STOP/)).toBeVisible();
    await expect(thread.getByRole("textbox", { name: "Message" })).toHaveCount(0);

    // Anyone can mark it unread again, for the whole team (owner, 2026-10-16): the list beside
    // it shows it unread, it stays unread while open, and the database says so.
    const unreadNow = async () =>
      (await admin.from("conversation").select("unread").eq("phone", customer).single()).data
        ?.unread;
    const listed = page
      .getByRole("list", { name: "Conversations" })
      .getByRole("listitem")
      .filter({ hasText: `(480) 555-01${customer.slice(-2)}` });
    await page.getByRole("button", { name: "Mark as Unread", exact: true }).click();
    await expect(listed.getByRole("link", { name: /unread/ })).toBeVisible();
    await expect.poll(unreadNow).toBe(true);

    // A right click on the row in the list marks it read again (gestures.md section 12: its
    // menu is titled with the conversation's name).
    await listed.getByRole("link").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Mark Read", exact: true }).click();
    await expect(listed.getByRole("link", { name: /unread/ })).toHaveCount(0);
    await expect.poll(unreadNow).toBe(false);
  } finally {
    // Give the number back, so the next run takes one again.
    await admin.from("phone_line").update({ status: "released" }).eq("id", line!.id);
  }
});
