// The demo film's edit (docs/plans/demo-video.md): every shot in order, how long it holds, which
// recording it shows and from where, how the camera moves, and the words on screen. Read by the
// frames page (demo/stage/film.js) and the render script. Under a minute (owner, 2026-12-17).
//
// Shot kinds: "title", "phone" (the iPhone app's recording, or a customer page on the phone),
// "web" (the website's recording in a browser window), "logo" (the closing shot).
// clip: { src, from (seconds into the recording), speed, url (web) }.
// cam: { from, to } poses: { layout: "right" | "left" | "center", focus: [u, v], zoom, raw }.
//   The camera runs one smooth curve through every shot's `to`, so it never stops mid-film.
// caption: { step, kicker, title, style: "side" | "over", side: "left" | "right" }. The version
//   without a voice shows each shot's title, a short line to read at a glance; the voiceover
//   version shows the kicker and, while a line is spoken, its words as they're said.
// say: a line of demo/narration.json, spoken `lead` seconds in; the shot holds until it ends,
//   unless `free` (the line runs on over the next shots).

// Where each step of the iPhone walk-through is in its recording (the test prints DEMO-STEP
// lines; the workflow saves them with the recording's start time).
const BASE = "/apps/video/build/demo/iphone";
const text = async (f) => fetch(`${BASE}/${f}`).then((r) => (r.ok ? r.text() : ""));
const started = Number((await text("recording-start.txt")).trim() || 0);
const steps = {};
for (const line of (await text("steps.txt")).split("\n")) {
  const m = line.match(/DEMO-STEP (\d+(?:\.\d+)?) (\S+)/);
  if (m && !(m[2] in steps)) steps[m[2]] = Number(m[1]) - started;
}
// The recording starts writing a little after the test notes its start, by a different amount
// each run: how far its picture runs ahead of the step marks (run 10: 31 s; run 12: 5 s, found
// from the On My Way sheet opening and closing against its taps).
export const SHIFT = -5;
/** Seconds into the iPhone recording: a step's start plus an offset. */
const at = (step, offset = 0) => Math.max(0, (steps[step] ?? 0) + SHIFT + offset);

const P = (from, dur, cam, caption, extra = {}) => ({
  kind: "phone",
  dur,
  clip: { src: "iphone", from },
  cam,
  caption,
  ...extra,
});
const Wb = (src, from, dur, url, cam, caption, extra = {}) => ({
  kind: "web",
  dur,
  clip: { src, from, url },
  cam,
  caption: caption && { style: "over", ...caption },
  ...extra,
});

// A caption: the chapter's number and name, and the shot's headline.
const C = (step, kicker, title, side) => ({ step, kicker, title, side });
const DAY = ["01", "The technician’s day"];
const REPORTS = ["02", "Reports"];
const BILLING = ["03", "Billing"];
const CUSTOMERS = ["04", "Customers"];
const ROUTES = ["05", "Techs & routes"];

export const shots = [
  {
    kind: "title",
    dur: 3,
    say: "title",
    title: "Run the whole job <em>from one app.</em>",
    sub: "For leak detection and pool service companies.",
  },

  // 01 The technician's day (the phone on the right, words on the left)
  P(
    at("mark-complete", -1.2),
    3.8,
    {
      from: { layout: "right", raw: { tx: -40, ty: 300, dist: 560, yaw: -0.6, pitch: -0.3 } },
      to: { layout: "right" },
      pre: 0.9,
      over: 1.5,
    },
    C(...DAY, "Every stop, in order."),
    { say: "today" },
  ),
  P(
    at("on-my-way-sheet", -10.6),
    3.4,
    { to: { layout: "right", focus: [0.5, 0.3], zoom: 1.12 } },
    C(...DAY, "One tap: On My Way."),
    {
      say: "omw",
      pop: [
        { rect: [0.041, 0.191, 0.959, 0.326], at: 1.4, hold: 1.1, lift: 9, r: 2.3 },
        { rect: [0.041, 0.355, 0.959, 0.405], at: 1.52, hold: 1.0, lift: 15, r: 3.6 },
      ],
    },
  ),
  P(
    at("checklist", 0.2),
    2.6,
    { to: { layout: "right" } },
    C(...DAY, "Checklists in a few taps."),
    { say: "checklist", pop: [{ rect: [0.015, 0.4, 0.985, 0.62], at: 0.5, hold: 1.0 }] },
  ),
  P(
    // The worked-out result. Framed low: the sheet's fields above still show the stale errors
    // from an early save.
    at("test-result", -1),
    2.4,
    { to: { layout: "right", focus: [0.5, 0.62], zoom: 1.5 } },
    C(...DAY, "Pressure tests, worked out."),
    { pop: [{ rect: [0.041, 0.575, 0.959, 0.69], at: 0.5, hold: 1.2, lift: 10, r: 2.3 }] },
  ),
  P(
    // The finding typed, then its severity picked.
    at("add-finding", 26.4),
    2.2,
    { to: { layout: "right", raw: { dist: 330, ty: 20 } } },
    C(...DAY, "Log each finding."),
  ),
  P(
    // Both findings pinned on the pool as it's drawn (demo/seed.mjs).
    at("diagram", 0.4),
    3,
    { to: { layout: "right", focus: [0.5, 0.48], zoom: 1.2 } },
    C(...DAY, "Pinned on the pool."),
    { pop: [{ rect: [0.041, 0.349, 0.959, 0.613], at: 0.5, hold: 1.6, lift: 12, r: 2.8 }] },
  ),

  // 02 Reports
  P(
    at("draft", -0.6),
    2.6,
    { to: { layout: "right" } },
    C(...REPORTS, "A written report in seconds."),
    { say: "report", pop: [{ rect: [0.02, 0.529, 0.98, 0.727], at: 0.9, hold: 1.2, lift: 10 }] },
  ),
  {
    kind: "phone",
    dur: 3,
    clip: { src: "customer-report", scrollFrom: 0, scrollTo: 1700 },
    cam: { to: { layout: "right" } },
    caption: C(...REPORTS, "What the homeowner gets."),
  },

  // 03 Billing
  P(
    // The repair picked from the price book.
    at("quote", -8.5),
    3,
    { to: { layout: "right" } },
    C(...BILLING, "Quotes from your price book."),
    { say: "billing" },
  ),
  P(at("payment", 0), 3, { to: { layout: "right" } }, C(...BILLING, "Paid on site.")),

  // 04 Customers
  Wb(
    "office-messages",
    1,
    3,
    "sundeckpro.com/messages",
    // Wide on the whole laptop as it arrives, then in to the page.
    {
      from: { raw: { dist: 1050, ty: -70, pitch: 0.2, yaw: -0.16 } },
      to: { raw: { dist: 560, ty: -6, pitch: 0.03 } },
    },
    C(...CUSTOMERS, "Every text in one thread."),
    { say: "messages" },
  ),

  // 05 Techs and routes
  Wb(
    "office-dispatch",
    1.2,
    4.4,
    "sundeckpro.com/schedule",
    { to: { raw: { dist: 480 } } },
    C(...ROUTES, "Drag a job onto a tech’s day."),
    { say: "routes", lead: 0.6, free: true },
  ),
  Wb(
    "office-dispatch",
    9.3,
    4.2,
    "sundeckpro.com/schedule",
    // Luis's column (centered on the board before the drag) and the toast above it.
    { to: { focus: [0.47, 0.33], zoom: 1.45 } },
    C(...ROUTES, "Optimize: 17 min less driving."),
  ),

  {
    kind: "logo",
    dur: 7.4,
    say: "end",
    lead: 2.6,
    clip: { src: "logo", from: 1.0 },
    layout: { full: 1.7, shrink: 1.3 },
    tagline: "Less paperwork. More pools.",
  },
];
