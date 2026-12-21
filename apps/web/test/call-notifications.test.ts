import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Missed calls and voicemails notify the team (owner, 2026-12-21), as a text does: Twilio's
// call webhooks against a pretend database, Twilio, and Expo's push service. One push per call,
// a voicemail's words when the transcript comes in time.

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

/** Just enough of supabase-js for the server code: filters, insert, update, reads. */
function table(name: string) {
  const rows = (tables[name] ??= []);
  const filters: ((r: Row) => boolean)[] = [];
  let patch: Row | null = null;
  let inserted: Row | null = null;
  let removing = false;
  const matching = () => (inserted ? [inserted] : rows.filter((r) => filters.every((f) => f(r))));
  /** The update (if any) applies once, when the query runs. */
  const run = () => {
    const hit = matching();
    if (patch) for (const r of hit) Object.assign(r, structuredClone(patch));
    if (removing) for (const r of hit) rows.splice(rows.indexOf(r), 1);
    patch = null;
    return hit.map((r) => ({ ...r }));
  };
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
    is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
    not: (k: string, _op: string, v: unknown) => (filters.push((r) => (r[k] ?? null) !== v), q),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
    order: () => q,
    limit: () => q,
    insert: (row: Row) => {
      const dup = row.provider_sid != null && rows.some((r) => r.provider_sid === row.provider_sid);
      if (dup) {
        inserted = null;
        filters.push(() => false);
        (q as { dupe?: boolean }).dupe = true;
        return q;
      }
      inserted = { id: crypto.randomUUID(), deleted_at: null, notified_at: null, ...row };
      rows.push(inserted);
      return q;
    },
    update: (p: Row) => ((patch = p), q),
    delete: () => ((removing = true), q),
    maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    single: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (done: (r: unknown) => unknown) => {
      const dupe = (q as { dupe?: boolean }).dupe;
      return done({
        data: run(),
        error: dupe ? { code: "23505", message: "duplicate" } : null,
      });
    },
  };
  return q;
}
const db = { from: table };
vi.mock("@/server/admin", () => ({ adminClient: () => db }));
vi.mock("@/server/review-shop", () => ({ isReviewShop: async () => false }));

/** Work Next runs after the response (`after`), kept to finish in the test. */
const later: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (f: () => Promise<unknown>) => later.push(Promise.resolve().then(f)),
}));

/** Pretend Twilio (a call's recordings) and Expo (pushes sent). */
let recordings: unknown[] = [];
const pushes: { to: string; title: string; body: string; data: Record<string, unknown> }[] = [];
function services(url: string, init?: RequestInit) {
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
  if (url.startsWith("https://exp.host/")) {
    const sent = JSON.parse(String(init?.body)) as typeof pushes;
    pushes.push(...sent);
    return json({ data: sent.map(() => ({ status: "ok" })) });
  }
  if (url.includes("/Recordings.json")) return json({ recordings });
  return Promise.resolve(new Response("{}", { status: 404 }));
}

const texting = await import("../src/server/texting");
const ORIGIN = "https://sundeckpro.test";
const LINE = "+17025550100";
const CUSTOMER = "+17025550123";

/** Everything after the response, with its waits over. */
async function settle() {
  while (later.length) {
    await vi.runAllTimersAsync();
    await later.shift();
  }
}

/** A customer calls; no one can take calls, so it's straight to voicemail. */
async function call(sid = "CA1", from = CUSTOMER) {
  await texting.incomingCall({ CallSid: sid, To: LINE, From: from, AccountSid: "AC1" }, ORIGIN);
}
const ended = (sid = "CA1", CallStatus = "completed") =>
  texting.callEnded({ CallSid: sid, CallStatus, AccountSid: "AC1" });
const recorded = (sid = "CA1", RecordingStatus = "completed") =>
  texting.voicemailRecorded({
    CallSid: sid,
    RecordingSid: "RE1",
    RecordingStatus,
    RecordingDuration: "14",
  });
const transcribed = (text: string, sid = "CA1", TranscriptionStatus = "completed") =>
  texting.voicemailTranscribed({
    CallSid: sid,
    TranscriptionStatus,
    TranscriptionText: text,
  });

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  later.length = 0;
  pushes.length = 0;
  recordings = [];
  tables.company = [{ id: "c1", name: "Blue Wave Pools", timezone: "UTC", settings: {} }];
  tables.phone_line = [
    {
      id: "l1",
      company_id: "c1",
      number: LINE,
      status: "active",
      pictures: true,
      ring_user_ids: [],
      voicemail_greeting: null,
      deleted_at: null,
    },
  ];
  tables.membership = [
    { company_id: "c1", user_id: "owner", role: "owner", status: "active", deleted_at: null },
    {
      company_id: "c1",
      user_id: "tech",
      role: "tech",
      status: "active",
      deleted_at: null,
      can_contact_customers: true,
    },
  ];
  tables.profile = [
    { id: "owner", notification_prefs: {} },
    { id: "tech", notification_prefs: {} },
  ];
  tables.push_device = [
    { id: "d1", user_id: "owner", service: "expo", token: "ExponentPushToken[owner]" },
    { id: "d2", user_id: "tech", service: "expo", token: "ExponentPushToken[tech]" },
  ];
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.stubEnv("TWILIO_ACCOUNT_SID", "AC_main");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "main");
  vi.stubGlobal("fetch", vi.fn(services));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const conversation = () => tables.conversation[0];
const callRow = () => tables.call_log[0];

describe("a missed call", () => {
  it("notifies the owners and admins once, and a tap opens the conversation", async () => {
    await call();
    expect(callRow().status).toBe("missed");
    // The caller hung up during the greeting: no recording.
    await ended();
    await settle();
    expect(pushes).toEqual([
      {
        to: "ExponentPushToken[owner]",
        title: CUSTOMER,
        body: "Missed call",
        data: { kind: "call", conversation: conversation().id },
        sound: "default",
        channelId: "default",
      },
    ]);
    // Twilio sends the call's end again: nothing more.
    await ended();
    await settle();
    expect(pushes).toHaveLength(1);
  });

  it("goes to the customer's techs on open jobs, with the customer's name, as a text does", async () => {
    tables.customer = [
      { id: "cu1", company_id: "c1", name: "Dana Smith", phone: "(702) 555-0123" },
    ];
    tables.job = [
      {
        id: "j1",
        bill_to_customer_id: "cu1",
        status: "scheduled",
        assigned_user_id: "tech",
        second_tech_id: null,
        deleted_at: null,
      },
    ];
    await call();
    await ended();
    await settle();
    expect(pushes.map((p) => [p.to, p.title, p.body])).toEqual([
      ["ExponentPushToken[tech]", "Dana Smith", "Missed call"],
    ]);
  });

  it("counts when the caller hangs up while the team's phones ring", async () => {
    tables.conversation = [{ id: "v1", company_id: "c1", phone: CUSTOMER, customer_id: null }];
    tables.call_log = [
      {
        company_id: "c1",
        conversation_id: "v1",
        direction: "in",
        status: "ringing",
        provider_sid: "CA9",
        notified_at: null,
      },
    ];
    await ended("CA9", "completed");
    await settle();
    expect(callRow().status).toBe("missed");
    expect(conversation()).toMatchObject({ last_preview: "Missed call", unread: true });
    expect(pushes.map((p) => p.body)).toEqual(["Missed call"]);
  });

  it("counts when the caller hangs up without saying anything at the beep", async () => {
    await call();
    await recorded("CA1", "absent");
    await ended();
    await settle();
    expect(pushes.map((p) => p.body)).toEqual(["Missed call"]);
  });

  it("isn't one when the team answered", async () => {
    tables.conversation = [{ id: "v1", company_id: "c1", phone: CUSTOMER, customer_id: null }];
    tables.call_log = [
      {
        company_id: "c1",
        conversation_id: "v1",
        direction: "in",
        status: "answered",
        provider_sid: "CA9",
        notified_at: null,
      },
    ];
    await ended("CA9");
    await settle();
    expect(pushes).toEqual([]);
  });

  it("follows Missed Calls and Voicemails, which follows Customer Texts until it's chosen", async () => {
    tables.profile[0].notification_prefs = { text: false };
    await call();
    await ended();
    await settle();
    expect(pushes).toEqual([]);

    tables.profile[0].notification_prefs = { text: false, call: true };
    await call("CA2");
    await ended("CA2");
    await settle();
    expect(pushes.map((p) => p.body)).toEqual(["Missed call"]);
  });
});

describe("a voicemail", () => {
  it("notifies once, with its words when the transcript comes in time", async () => {
    await call();
    await texting.voicemailDone({ CallSid: "CA1", RecordingSid: "RE1", RecordingDuration: "14" });
    recordings = [{ sid: "RE1" }];
    // The call's end lands before the recording is saved: it's a voicemail, not a missed call.
    await ended();
    await recorded();
    await transcribed("Hi, my pool is losing\nan inch a day. Call me back.");
    await settle();
    expect(pushes).toEqual([
      expect.objectContaining({
        title: CUSTOMER,
        body: "Voicemail: Hi, my pool is losing an inch a day. Call me back.",
        data: { kind: "call", conversation: conversation().id },
      }),
    ]);
    expect(callRow()).toMatchObject({ status: "voicemail", recording_sid: "RE1" });
    expect(conversation()).toMatchObject({ last_preview: "Voicemail", unread: true });
  });

  it("notifies without the words when the transcript is late, and only once", async () => {
    await call();
    recordings = [{ sid: "RE1" }];
    await recorded();
    await ended();
    await settle();
    expect(pushes.map((p) => p.body)).toEqual(["New voicemail"]);
    expect(vi.getTimerCount()).toBe(0);
    await transcribed("Call me back.");
    await settle();
    expect(pushes).toHaveLength(1);
    expect(callRow().transcript).toBe("Call me back.");
  });

  it("doesn't wait when Twilio can't make out the words", async () => {
    await call();
    await recorded();
    await transcribed("", "CA1", "failed");
    expect(pushes.map((p) => p.body)).toEqual(["New voicemail"]);
    await settle();
    expect(pushes).toHaveLength(1);
  });

  it("waits up to 30 seconds for the transcript", async () => {
    await call();
    await recorded();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(pushes).toEqual([]);
    await transcribed("Gate code is 4821.");
    expect(pushes.map((p) => p.body)).toEqual(["Voicemail: Gate code is 4821."]);
    await settle();
    expect(pushes).toHaveLength(1);
  });
});

describe("the number's call webhooks", () => {
  it("send the call's end to Sundeck Pro, so a missed call can be told", async () => {
    const { numberWebhooks } = await import("../src/server/twilio");
    expect(numberWebhooks(ORIGIN)).toEqual({
      SmsUrl: `${ORIGIN}/api/twilio/sms`,
      VoiceUrl: `${ORIGIN}/api/twilio/voice`,
      StatusCallback: `${ORIGIN}/api/twilio/voice/ended`,
      StatusCallbackMethod: "POST",
    });
  });

  it("hear when a voicemail is left empty", async () => {
    const res = await texting.incomingCall({ CallSid: "CA1", To: LINE, From: CUSTOMER }, ORIGIN);
    expect(await res.text()).toContain('recordingStatusCallbackEvent="completed absent"');
  });
});
