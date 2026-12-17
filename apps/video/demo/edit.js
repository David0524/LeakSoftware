// The demo film's edit (docs/plans/demo-video.md): every shot in order, how long it holds, which
// recording it shows and from where, how the camera moves, and the words on screen. Read by the
// frames page (demo/stage/film.js) and the render script. Under a minute (owner, 2026-12-17).
//
// Shot kinds: "title", "phone" (the iPhone app's recording, or a customer page on the phone),
// "web" (the website's recording in a browser window), "logo" (the closing shot).
// clip: { src, from (seconds into the recording), speed, url (web) }.
// cam: { from, to } poses: { layout: "right" | "left" | "center", focus: [u, v], zoom, raw }.
//   The camera runs one smooth curve through every shot's `to`, so it never stops mid-film.
// caption: { step, kicker, title, style: "side" | "over", side: "left" | "right" }.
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
/** Seconds into the iPhone recording: a step's start plus an offset. */
const at = (step, offset = 0) => Math.max(0, (steps[step] ?? 0) + offset);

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

export const shots = [
  {
    kind: "title",
    dur: 3,
    say: "title",
    title: "Run the whole job <em>from one app.</em>",
    sub: "For leak detection and pool service companies.",
  },

  // 01 The technician's day
  P(
    at("today", 0.6),
    4,
    {
      from: { layout: "right", raw: { tx: -40, ty: 300, dist: 560, yaw: -0.6, pitch: -0.3 } },
      to: { layout: "right" },
      pre: 0.9,
      over: 1.5,
    },
    { step: "01", kicker: "The technician’s day", title: "Every stop, in order." },
    { say: "today" },
  ),
  P(at("on-my-way", -0.4), 3.6, { to: { focus: [0.5, 0.62], zoom: 1.5 } }, null, {
    say: "omw",
  }),
  P(
    at("checklist", 0.2),
    2.1,
    { to: { layout: "left" } },
    {
      step: "01",
      kicker: "The technician’s day",
      title: "Checklists in a few taps.",
      side: "right",
    },
    { say: "checklist", free: true },
  ),
  P(at("test-result", -1.2), 1.7, { to: { layout: "left", raw: { dist: 370 } } }, null),
  P(at("add-finding", 7.5), 1.9, { to: { focus: [0.5, 0.45], zoom: 1.35 } }, null),

  // 02 Reports
  P(
    at("draft", -0.6),
    2.4,
    { to: { layout: "right" } },
    { step: "02", kicker: "Reports", title: "A written report in seconds." },
    { say: "report", free: true },
  ),
  P(at("sign-report", -1.4), 3.1, { to: { layout: "right", raw: { dist: 360 } } }, null),
  {
    kind: "phone",
    dur: 2.6,
    clip: { src: "customer-report", scrollFrom: 0, scrollTo: 1700 },
    cam: { to: { layout: "left" } },
    caption: { step: "02", kicker: "Reports", title: "What the homeowner gets.", side: "right" },
  },

  // 03 Billing
  P(
    at("send-quote", -1.6),
    2.6,
    { to: { layout: "right" } },
    { step: "03", kicker: "Billing", title: "Quote, invoice, paid." },
    { say: "billing", free: true },
  ),
  P(at("payment", 1.2), 3, { to: { focus: [0.5, 0.55], zoom: 1.3 } }, null),

  // 04 Customers
  P(
    at("messages", 1.5),
    3.4,
    { to: { layout: "left" } },
    { step: "04", kicker: "Customers", title: "Every text in one thread.", side: "right" },
    { say: "messages" },
  ),
  Wb(
    "office-messages",
    1,
    2.6,
    "sundeckpro.com/messages",
    { from: { raw: { dist: 560 } }, to: { focus: [0.62, 0.5], zoom: 1.25 } },
    null,
  ),

  // 05 Techs and routes
  Wb(
    "office-dispatch",
    0.8,
    7.2,
    "sundeckpro.com/schedule",
    { to: { focus: [0.55, 0.5], zoom: 1.2 } },
    { step: "05", kicker: "Techs & routes", title: "Drag a job onto a day. Optimize." },
    { say: "routes", lead: 0.8 },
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
