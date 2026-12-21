import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  conversationPreview,
  formatPhone,
  inBusinessHours,
  optKeyword,
  isUsNumber,
  toE164,
  isManagerRole,
  friendlyError,
  canContactCustomers,
  NO_CONTACT_MESSAGE,
} from "@leakbook/core";
import { friendlyDbError } from "@/lib/limits";
import { isUuid } from "@/lib/uuid";
import { adminClient } from "./admin";
import { notifyCall, notifyText } from "./notify-events";
import { REVIEW_CALLS_MESSAGE, isReviewShop } from "./review-shop";
import { LIMIT_MESSAGE, READ_ONLY_MESSAGE, shopWritable, takeAllowance } from "./usage";
import { lineRoute } from "./texting-registration";
import {
  callHasRecording,
  fetchTwilioFile,
  sendText,
  startBridgeCall,
  twilioConfigured,
  twiml,
  xml,
} from "./twilio";

// Company texting and calls (owner, 2026-10-16), as Housecall Pro does them: one company number
// per shop; texts and calls with each customer in one conversation the whole team sees. The
// signed-in person's own client checks access; the service role writes (members can't write
// texts directly, only through here).

export class TextingError extends Error {}

type Db = SupabaseClient;

export interface PhoneLine {
  id: string;
  company_id: string;
  number: string;
  status: "pending" | "active" | "released";
  pictures: boolean;
  ring_user_ids: string[];
  voicemail_greeting: string | null;
}

export interface Picture {
  path: string;
  type: string;
}

function admin(): Db {
  const a = adminClient();
  if (!a) throw new TextingError("Texting isn’t switched on for Sundeck Pro yet.");
  return a;
}

/** The shop's working number, if it has one. */
export async function activeLine(db: Db, companyId: string): Promise<PhoneLine | null> {
  const { data } = await db
    .from("phone_line")
    .select("id, company_id, number, status, pictures, ring_user_ids, voicemail_greeting")
    .eq("company_id", companyId)
    .neq("status", "released")
    .is("deleted_at", null)
    .maybeSingle();
  return (data as PhoneLine | null) ?? null;
}

async function lineByNumber(db: Db, number: string) {
  const { data } = await db
    .from("phone_line")
    .select("id, company_id, number, status, pictures, ring_user_ids, voicemail_greeting")
    .eq("number", number)
    .neq("status", "released")
    .is("deleted_at", null)
    .maybeSingle();
  return (data as PhoneLine | null) ?? null;
}

/**
 * Whether this person may text, call, and read the inbox for this shop (Text and Call
 * Customers, owner 2026-11-23; core contact.ts): owners and admins always, techs unless it's off.
 */
export async function mayContactCustomers(companyId: string, userId: string): Promise<boolean> {
  const { data } = await admin()
    .from("membership")
    .select("*")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();
  // Sundeck Pro support sessions aren't members and work as an admin.
  if (!data) return true;
  return canContactCustomers(data.role as string, data.can_contact_customers as boolean | null);
}

/** The conversation with a phone number, made (and matched to a customer) the first time. */
async function conversationFor(db: Db, companyId: string, phone: string) {
  const { data: found } = await db
    .from("conversation")
    .select("id, customer_id, opted_out")
    .eq("company_id", companyId)
    .eq("phone", phone)
    .is("deleted_at", null)
    .maybeSingle();
  if (found) return found as { id: string; customer_id: string | null; opted_out: boolean };
  // Customers' numbers are typed every which way; compare them as +1...
  const { data: customers } = await db
    .from("customer")
    .select("id, phone")
    .eq("company_id", companyId)
    .not("phone", "is", null)
    .is("deleted_at", null);
  const customer = (customers ?? []).find((c) => toE164(c.phone as string) === phone);
  const { data: made, error } = await db
    .from("conversation")
    .insert({ company_id: companyId, phone, customer_id: customer?.id ?? null })
    .select("id, customer_id, opted_out")
    .single();
  if (error?.code === "23505") {
    // Another webhook made it first (carriers split a text and its picture into two
    // messages that arrive together): use that one, so neither message is lost.
    const { data: again } = await db
      .from("conversation")
      .select("id, customer_id, opted_out")
      .eq("company_id", companyId)
      .eq("phone", phone)
      .is("deleted_at", null)
      .maybeSingle();
    if (again) return again as { id: string; customer_id: string | null; opted_out: boolean };
  }
  if (error) throw new TextingError(friendlyDbError(error.message));
  return made as { id: string; customer_id: string | null; opted_out: boolean };
}

async function touch(db: Db, conversationId: string, preview: string, unread: boolean) {
  await db
    .from("conversation")
    .update({ last_at: new Date().toISOString(), last_preview: preview, unread })
    .eq("id", conversationId);
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export interface SendInput {
  /** An existing conversation, or a customer (their phone), or a phone in the company. */
  conversationId?: string;
  customerId?: string;
  companyId?: string;
  phone?: string;
  body: string;
  pictures?: Picture[];
  jobId?: string | null;
  /**
   * An id the sender made for this one message (a UUID, kept while the same message is tried
   * again): a text sent twice with it is sent once, and the second answer is the first's.
   */
  requestId?: string;
  /**
   * Written by the person (Messages, a customer's Text button, On My Way), not a document the
   * server sends: refused for a tech without Text and Call Customers (owner, 2026-11-23).
   */
  freeForm?: boolean;
}

/** A text from the same person to the same conversation this many seconds ago is a double tap. */
const REPEAT_SECONDS = 10;

/**
 * Send a text from the company number, as the signed-in person; `userId` null is the shop
 * itself (the daily run's monthly invoices, with `user` the server's client).
 */
export async function sendCompanyText(
  user: Db,
  userId: string | null,
  input: SendInput,
  origin: string,
) {
  const body = input.body.trim();
  // The phone app's API passes JSON straight through: check its shape (security review
  // 2026-10-16), up to 10 pictures, images only.
  const raw: unknown = input.pictures ?? [];
  if (
    !Array.isArray(raw) ||
    raw.length > 10 ||
    raw.some(
      (p) =>
        typeof p?.path !== "string" ||
        typeof p?.type !== "string" ||
        !/^image\/[a-z0-9.+-]+$/i.test(p.type),
    )
  )
    throw new TextingError("Send up to 10 photos.");
  const pictures = raw as Picture[];
  if (!body && pictures.length === 0) throw new TextingError("Write a message first.");
  if (body.length > 1600) throw new TextingError("That’s too long for a text.");

  // Find who it goes to, through the person's own access.
  let companyId: string;
  let phone: string | null;
  if (input.conversationId) {
    const { data } = await user
      .from("conversation")
      .select("company_id, phone")
      .eq("id", input.conversationId)
      .maybeSingle();
    if (!data) throw new TextingError("That conversation isn’t there.");
    companyId = data.company_id as string;
    phone = data.phone as string;
  } else if (input.customerId) {
    const { data } = await user
      .from("customer")
      .select("company_id, phone")
      .eq("id", input.customerId)
      .maybeSingle();
    if (!data) throw new TextingError("That customer isn’t there.");
    companyId = data.company_id as string;
    phone = toE164(data.phone as string | null);
    if (!phone) throw new TextingError("Add a mobile number for this customer first.");
  } else {
    phone = toE164(input.phone);
    if (!phone || !input.companyId) throw new TextingError("Enter a phone number.");
    const { data } = await user
      .from("company")
      .select("id")
      .eq("id", input.companyId)
      .maybeSingle();
    if (!data) throw new TextingError("Sign in again.");
    companyId = input.companyId;
  }
  if (input.freeForm && userId && !(await mayContactCustomers(companyId, userId)))
    throw new TextingError(NO_CONTACT_MESSAGE);
  if (!isUsNumber(phone)) throw new TextingError("Sundeck Pro texts US and Canadian numbers only.");
  if (!(await shopWritable(user, companyId))) throw new TextingError(READ_ONLY_MESSAGE);
  // Pictures must be ones this person can open: from a conversation they can see, or their own
  // upload (security audit, 2026-10-17).
  for (const p of pictures) {
    if (!p.path.startsWith(`${companyId}/`))
      throw new TextingError("That picture isn’t this shop’s.");
    const { error: unreadable } = await user.storage.from("texts").createSignedUrl(p.path, 60);
    if (unreadable) throw new TextingError("That picture isn’t this shop’s.");
  }

  const db = admin();
  const line = await activeLine(db, companyId);
  // A pending line (the shop's own number, not set up yet) isn't Sundeck Pro's to send from.
  if (line?.status !== "active")
    throw new TextingError("Set up a company number first (Settings › Phone and Texting).");
  if (pictures.length && !line.pictures)
    throw new TextingError("Pictures in texts are turned off.");
  const conv = input.conversationId
    ? { id: input.conversationId, ...(await optedOut(db, input.conversationId)) }
    : await conversationFor(db, companyId, phone);
  if (conv.opted_out)
    throw new TextingError("This customer replied STOP. They can text START to get texts again.");
  // A message sent twice (a double tap, a slow answer asked again) goes out once.
  const requestId = input.requestId && isUuid(input.requestId) ? input.requestId : undefined;
  const sentBefore = async () => {
    if (requestId) {
      const { data } = await db
        .from("text_message")
        .select("id, conversation_id")
        .eq("id", requestId)
        .eq("company_id", companyId)
        .maybeSingle();
      return data
        ? { id: data.id as string, conversationId: data.conversation_id as string }
        : null;
    }
    // Older apps send no id: the same words from the same person a moment ago.
    if (!body || pictures.length || !userId) return null;
    const { data } = await db
      .from("text_message")
      .select("id, conversation_id")
      .eq("conversation_id", conv.id)
      .eq("direction", "out")
      .eq("sent_by", userId)
      .eq("body", body)
      .gte("created_at", new Date(Date.now() - REPEAT_SECONDS * 1000).toISOString())
      .limit(1);
    const first = data?.[0];
    return first
      ? { id: first.id as string, conversationId: first.conversation_id as string }
      : null;
  };
  const before = await sentBefore();
  if (before) return { ...before, demo: !twilioConfigured() };
  if (!(await takeAllowance(companyId, "text", 1, db))) throw new TextingError(LIMIT_MESSAGE);

  const { data: row, error } = await db
    .from("text_message")
    .insert({
      ...(requestId ? { id: requestId } : {}),
      company_id: companyId,
      conversation_id: conv.id,
      direction: "out",
      body: body || null,
      media: pictures,
      status: "queued",
      sent_by: userId,
      job_id: input.jobId ?? null,
    })
    .select("id")
    .single();
  if (error?.code === "23505" && requestId) {
    // The same message arrived twice at once: the other request is sending it.
    const again = await sentBefore();
    if (again) return { ...again, demo: !twilioConfigured() };
  }
  if (error) throw new TextingError(friendlyDbError(error.message));

  // Twilio fetches pictures from links that work for a few days.
  const mediaUrls: string[] = [];
  for (const p of pictures) {
    const { data } = await db.storage.from("texts").createSignedUrl(p.path, 7 * 86_400);
    if (data?.signedUrl) mediaUrls.push(data.signedUrl);
  }
  let status: "queued" | "sent" | "failed" = "failed";
  let errorText: string | null = null;
  let providerSid: string | null = null;
  try {
    // The App Review shop's texts are recorded as sent and never reach Twilio.
    const hold = await isReviewShop(companyId, db);
    const sent = await sendText(
      {
        ...(await lineRoute(db, companyId)),
        from: line.number,
        to: phone,
        body,
        mediaUrls,
        statusCallback: `${origin}/api/twilio/status`,
      },
      { hold },
    );
    status = sent.status;
    providerSid = sent.sid;
  } catch (e) {
    errorText = e instanceof Error ? e.message : String(e);
  }
  await db
    .from("text_message")
    .update({ status, provider_sid: providerSid, error: errorText })
    .eq("id", row.id);
  await touch(
    db,
    conv.id,
    conversationPreview({ kind: "text", body, pictures: pictures.length }),
    false,
  );
  // The carrier's own words are in the message's error column; people read the plain version.
  if (errorText) throw new TextingError(friendlyError(`Not sent: ${errorText}`));
  return { id: row.id as string, conversationId: conv.id, demo: !twilioConfigured() };
}

async function optedOut(db: Db, conversationId: string) {
  const { data } = await db
    .from("conversation")
    .select("opted_out")
    .eq("id", conversationId)
    .single();
  return { opted_out: Boolean(data?.opted_out) };
}

// ---------------------------------------------------------------------------
// Webhooks: texts in, delivery updates
// ---------------------------------------------------------------------------

/** A text (and its pictures) from a customer. Returns the TwiML reply. */
export async function receiveText(params: Record<string, string>): Promise<Response> {
  const db = admin();
  const line = await lineByNumber(db, params.To ?? "");
  // Short codes and named senders aren't customers: nothing to file them under.
  const from = toE164(params.From);
  if (!line || !from) return twiml("");
  const conv = await conversationFor(db, line.company_id, from);

  const pictures: Picture[] = [];
  const count = Number(params.NumMedia ?? 0);
  for (let i = 0; i < Math.min(count, 10); i++) {
    const url = params[`MediaUrl${i}`];
    const type = params[`MediaContentType${i}`] ?? "application/octet-stream";
    if (!url) continue;
    const res = await fetchTwilioFile(url).catch(() => null);
    if (!res?.ok) continue;
    const ext = type.split("/")[1]?.split(";")[0] ?? "bin";
    const path = `${line.company_id}/${conv.id}/${params.MessageSid ?? crypto.randomUUID()}-${i}.${ext}`;
    const { error } = await db.storage
      .from("texts")
      .upload(path, await res.arrayBuffer(), { contentType: type, upsert: true });
    if (!error) pictures.push({ path, type });
  }

  // Each message once: Twilio retries a webhook that didn't answer in time.
  const { error } = await db.from("text_message").insert({
    company_id: line.company_id,
    conversation_id: conv.id,
    direction: "in",
    body: params.Body ?? null,
    media: pictures,
    status: "received",
    provider_sid: params.MessageSid ?? null,
  });
  if (error && error.code !== "23505") throw new TextingError(friendlyDbError(error.message));
  // A new text (not Twilio's retry of one already filed) reaches the team's phones.
  if (!error && !conv.opted_out)
    await notifyText(db, {
      companyId: line.company_id,
      conversationId: conv.id,
      customerId: conv.customer_id,
      from,
      body: params.Body ?? "",
    });

  const keyword = optKeyword(params.Body);
  if (keyword === "stop" || keyword === "start") {
    await db
      .from("conversation")
      .update({ opted_out: keyword === "stop" })
      .eq("id", conv.id);
  }
  await touch(
    db,
    conv.id,
    conversationPreview({ kind: "text", body: params.Body ?? "", pictures: pictures.length }),
    true,
  );
  // Carriers (with the registered campaign) answer STOP, START, and HELP themselves.
  return twiml("");
}

const STATUS: Record<string, string> = {
  queued: "queued",
  accepted: "queued",
  sending: "queued",
  sent: "sent",
  delivered: "delivered",
  undelivered: "undelivered",
  failed: "failed",
};

/** Delivery updates for texts we sent. */
export async function textStatus(params: Record<string, string>) {
  const status = STATUS[params.MessageStatus ?? ""];
  if (!status || !params.MessageSid) return;
  await admin()
    .from("text_message")
    .update({
      status,
      error: params.ErrorCode ? `Carrier error ${params.ErrorCode}` : null,
    })
    .eq("provider_sid", params.MessageSid);
}

// ---------------------------------------------------------------------------
// Calls (as Housecall Pro: ring the team in business hours, then voicemail)
// ---------------------------------------------------------------------------

async function companyInfo(db: Db, companyId: string) {
  const { data } = await db
    .from("company")
    .select("name, timezone, settings")
    .eq("id", companyId)
    .single();
  return data as { name: string; timezone: string; settings: unknown };
}

/**
 * The team phones that ring: the line's chosen people, else the owners and admins; never
 * someone without Text and Call Customers.
 */
async function ringPhones(db: Db, line: PhoneLine): Promise<string[]> {
  const { data: members } = await db
    .from("membership")
    .select(
      // `*`: a database without can_contact_customers yet still rings the team.
      "*, profile:profile!membership_user_profile_fkey(phone)",
    )
    .eq("company_id", line.company_id)
    .eq("status", "active");
  // Never someone without Text and Call Customers (owner, 2026-11-23).
  const rows = (
    (members ?? []) as unknown as {
      user_id: string;
      role: string;
      can_contact_customers: boolean | null;
      profile: { phone: string | null } | null;
    }[]
  ).filter((m) => canContactCustomers(m.role, m.can_contact_customers));
  const chosen = line.ring_user_ids.length
    ? rows.filter((m) => line.ring_user_ids.includes(m.user_id))
    : rows.filter((m) => isManagerRole(m.role));
  return [...new Set(chosen.map((m) => toE164(m.profile?.phone)).filter((p): p is string => !!p))];
}

function voicemail(origin: string, greeting: string): Response {
  return twiml(
    `<Say voice="Polly.Joanna">${xml(greeting)}</Say>` +
      `<Record maxLength="120" playBeep="true" transcribe="true"` +
      ` transcribeCallback="${origin}/api/twilio/transcription"` +
      ` recordingStatusCallback="${origin}/api/twilio/recording"` +
      // "absent": the caller hung up without saying anything, a missed call after all.
      ` recordingStatusCallbackEvent="completed absent"` +
      ` action="${origin}/api/twilio/voice/done"/>`,
  );
}

const greetingFor = (line: PhoneLine, company: string) =>
  line.voicemail_greeting?.trim() ||
  `Thanks for calling ${company}. We can’t take your call right now. Leave a message and we’ll call you back.`;

/** A customer calls the company number. */
export async function incomingCall(params: Record<string, string>, origin: string) {
  const db = admin();
  const line = await lineByNumber(db, params.To ?? "");
  if (!line) return twiml(`<Say>This number isn’t in service.</Say><Hangup/>`);
  const from = toE164(params.From);
  const conv = from ? await conversationFor(db, line.company_id, from) : null;
  // Each call once: Twilio retries a webhook that didn't answer in time. (A plain insert: the
  // unique index on provider_sid is partial, which ON CONFLICT (provider_sid) can't use.)
  const { error } = await db.from("call_log").insert({
    company_id: line.company_id,
    conversation_id: conv?.id ?? null,
    direction: "in",
    status: "ringing",
    provider_sid: params.CallSid ?? null,
  });
  if (error && error.code !== "23505") throw new TextingError(friendlyDbError(error.message));
  const company = await companyInfo(db, line.company_id);
  const phones = await ringPhones(db, line);
  if (!phones.length || !inBusinessHours(new Date(), company.timezone, company.settings)) {
    // Straight to voicemail: a missed call for the team, even if they hang up without leaving
    // a message (a recording turns it into a voicemail). Security review 2026-10-16.
    if (params.CallSid) {
      await db.from("call_log").update({ status: "missed" }).eq("provider_sid", params.CallSid);
    }
    if (conv) await touch(db, conv.id, "Missed call", true);
    return voicemail(origin, greetingFor(line, company.name));
  }
  // Everyone's phone rings at once; the first to answer gets the call. The customer's number
  // shows, so the team knows who's calling.
  return twiml(
    `<Dial timeout="20" answerOnBridge="true" callerId="${xml(params.From ?? line.number)}"` +
      ` action="${origin}/api/twilio/voice/after">` +
      phones.map((p) => `<Number>${xml(p)}</Number>`).join("") +
      `</Dial>`,
  );
}

/** After ringing the team: answered, or on to voicemail. */
export async function afterDial(params: Record<string, string>, origin: string) {
  const db = admin();
  const answered = params.DialCallStatus === "completed";
  const { data: call } = await db
    .from("call_log")
    .update(
      answered
        ? { status: "answered", duration_seconds: Number(params.DialCallDuration ?? 0) }
        : { status: "missed" },
    )
    .eq("provider_sid", params.CallSid)
    .select("company_id, conversation_id")
    .maybeSingle();
  if (call?.conversation_id) {
    await touch(db, call.conversation_id as string, answered ? "Call" : "Missed call", !answered);
  }
  if (answered) return twiml("<Hangup/>");
  const line = call ? await activeLine(db, call.company_id as string) : null;
  const company = call ? await companyInfo(db, call.company_id as string) : null;
  return voicemail(origin, line && company ? greetingFor(line, company.name) : "Leave a message.");
}

/** The caller finished their voicemail (or hung up during it): the recording, if there is one. */
export async function voicemailDone(params: Record<string, string>) {
  if (!params.CallSid || !params.RecordingSid || !(Number(params.RecordingDuration) > 0)) return;
  await admin()
    .from("call_log")
    .update({ recording_sid: params.RecordingSid })
    .eq("provider_sid", params.CallSid)
    .is("recording_sid", null);
}

/** A voicemail was recorded. */
export async function voicemailRecorded(params: Record<string, string>) {
  if (params.RecordingStatus && params.RecordingStatus !== "completed") {
    // Nothing was recorded: the team hears about a missed call.
    if (["absent", "failed"].includes(params.RecordingStatus) && params.CallSid)
      await noticeCall(admin(), params.CallSid, false);
    return;
  }
  const db = admin();
  const { data: call } = await db
    .from("call_log")
    .update({
      status: "voicemail",
      recording_sid: params.RecordingSid,
      duration_seconds: Number(params.RecordingDuration ?? 0),
    })
    .eq("provider_sid", params.CallSid)
    .select("conversation_id")
    .maybeSingle();
  if (call?.conversation_id) await touch(db, call.conversation_id as string, "Voicemail", true);
  // The transcript usually follows soon after and notifies with the words (voicemailTranscribed).
  // If it hasn't come within 30 seconds, the voicemail notifies without them.
  const callSid = params.CallSid;
  if (callSid)
    after(async () => {
      await pause(CALL_TIMING.transcriptWaitMs);
      await noticeCall(db, callSid, true);
    });
}

/** The voicemail's words, when Twilio has them. */
export async function voicemailTranscribed(params: Record<string, string>) {
  if (!params.CallSid) return;
  const db = admin();
  const done = params.TranscriptionStatus === "completed" && !!params.TranscriptionText;
  if (done)
    await db
      .from("call_log")
      .update({ transcript: params.TranscriptionText })
      .eq("provider_sid", params.CallSid);
  // Twilio couldn't make out the words: no reason to wait any longer.
  if (done || params.TranscriptionStatus === "failed") await noticeCall(db, params.CallSid, true);
}

const ENDED = ["completed", "busy", "no-answer", "canceled", "failed"];

/**
 * A call to the company number ended (the number's StatusCallback). Unanswered, with no
 * voicemail, it's a missed call, and the team hears about it. Its last webhooks (the Dial's
 * answer, the voicemail's recording) can land a moment after this one, so it waits for them.
 */
export async function callEnded(params: Record<string, string>) {
  const callSid = params.CallSid;
  if (!callSid || !ENDED.includes(params.CallStatus ?? "")) return;
  const account = /^AC\w+$/.test(params.AccountSid ?? "") ? params.AccountSid : null;
  const db = admin();
  after(async () => {
    await pause(CALL_TIMING.settleMs);
    const { data: call } = await db
      .from("call_log")
      .select("status, recording_sid, conversation_id, notified_at")
      .eq("provider_sid", callSid)
      .eq("direction", "in")
      .maybeSingle();
    // Answered, a voicemail (which notifies itself), or already told.
    if (!call || call.notified_at || call.recording_sid) return;
    if (call.status !== "ringing" && call.status !== "missed") return;
    if (await callHasRecording(callSid, account)) return;
    if (call.status === "ringing") {
      // They hung up while the team's phones rang.
      await db
        .from("call_log")
        .update({ status: "missed" })
        .eq("provider_sid", callSid)
        .eq("status", "ringing");
      if (call.conversation_id)
        await touch(db, call.conversation_id as string, "Missed call", true);
    }
    await noticeCall(db, callSid, false);
  });
}

/**
 * How long a call's end waits for its last webhooks, and how long a new voicemail waits for its
 * transcript before it notifies without the words.
 */
export const CALL_TIMING = { settleMs: 5_000, transcriptWaitMs: 30_000 };

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Tell the team about a missed call or a voicemail (owner, 2026-12-21), once per call: the first
 * to set the call's notified_at sends it, so a call that ends in a voicemail notifies as a
 * voicemail only, and Twilio's retries notify nothing.
 */
async function noticeCall(db: Db, callSid: string, voicemail: boolean) {
  const { data: call } = await db
    .from("call_log")
    .update({ notified_at: new Date().toISOString() })
    .eq("provider_sid", callSid)
    .eq("direction", "in")
    .is("notified_at", null)
    .select("company_id, conversation_id, transcript")
    .maybeSingle();
  // A caller with no number (blocked) has no conversation to open.
  if (!call?.conversation_id) return;
  const { data: conv } = await db
    .from("conversation")
    .select("customer_id, phone")
    .eq("id", call.conversation_id)
    .maybeSingle();
  if (!conv) return;
  await notifyCall(db, {
    companyId: call.company_id as string,
    conversationId: call.conversation_id as string,
    customerId: (conv.customer_id as string | null) ?? null,
    from: conv.phone as string,
    voicemail,
    transcript: (call.transcript as string | null) ?? null,
  });
}

/**
 * Call a customer from the company number: Twilio rings the person's own phone first, then
 * connects them, so the customer sees the company number (as Housecall Pro does).
 */
export async function startCall(user: Db, userId: string, conversationId: string, origin: string) {
  const { data: conv } = await user
    .from("conversation")
    .select("id, company_id, phone")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conv) throw new TextingError("That conversation isn’t there.");
  // The inbox's rules already hide it from someone without Text and Call Customers; said
  // plainly here too.
  if (!(await mayContactCustomers(conv.company_id as string, userId)))
    throw new TextingError(NO_CONTACT_MESSAGE);
  if (!(await shopWritable(user, conv.company_id as string)))
    throw new TextingError(READ_ONLY_MESSAGE);
  const db = admin();
  // A call rings a real phone (the caller's own first): never from the App Review shop.
  if (await isReviewShop(conv.company_id as string, db))
    throw new TextingError(REVIEW_CALLS_MESSAGE);
  const line = await activeLine(db, conv.company_id as string);
  if (line?.status !== "active")
    throw new TextingError("Set up a company number first (Settings › Phone and Texting).");
  if (!isUsNumber(conv.phone as string))
    throw new TextingError("Sundeck Pro calls US and Canadian numbers only.");
  const { data: me } = await db.from("profile").select("phone").eq("id", userId).single();
  const mine = toE164(me?.phone as string | null);
  if (!isUsNumber(mine))
    throw new TextingError(
      "Add your mobile number first (Settings › Phone and Texting, or Settings in the phone app).",
    );
  if (!(await takeAllowance(conv.company_id as string, "call", 1, db)))
    throw new TextingError(LIMIT_MESSAGE);
  const providerSid = await startBridgeCall({
    account: (await lineRoute(db, conv.company_id as string)).account,
    from: line.number,
    ringPhone: mine,
    twimlUrl: `${origin}/api/twilio/voice/bridge?to=${encodeURIComponent(conv.phone as string)}`,
    statusCallback: `${origin}/api/twilio/voice/status`,
  });
  await db.from("call_log").insert({
    company_id: conv.company_id,
    conversation_id: conv.id,
    direction: "out",
    status: "ringing",
    user_id: userId,
    provider_sid: providerSid,
  });
  await touch(db, conv.id as string, "Call", false);
  return { calling: formatPhone(mine), demo: !twilioConfigured() };
}

/** The bridge's second leg: connect the team member to the customer as the company. */
export async function bridgeTwiml(params: Record<string, string>, to: string) {
  const db = admin();
  // The first leg was placed from the company number to the team member.
  const line = await lineByNumber(db, params.From ?? "");
  const customer = toE164(to);
  if (!line || !customer) return twiml("<Say>That call can’t be placed.</Say><Hangup/>");
  return twiml(`<Dial callerId="${xml(line.number)}"><Number>${xml(customer)}</Number></Dial>`);
}

/** Outbound call progress: answered, or not. */
export async function callStatus(params: Record<string, string>) {
  const done = params.CallStatus === "completed";
  const failed = ["busy", "no-answer", "failed", "canceled"].includes(params.CallStatus ?? "");
  if (!done && !failed) return;
  await admin()
    .from("call_log")
    .update(
      done
        ? { status: "completed", duration_seconds: Number(params.CallDuration ?? 0) }
        : { status: "failed" },
    )
    .eq("provider_sid", params.CallSid);
}
