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

// Shots of the iPhone walk-through name seconds into its recording, as its frames are numbered
// (demo/prepare.ts). Find them with the test's step marks (steps.txt) and the timed taps
// (taps.json, demo/taps.py): the picture answers a mark a few seconds after it's printed.
const rec = (t) => t;

const P = (from, dur, cam, caption, { speed, ...extra } = {}) => ({
  kind: "phone",
  dur,
  clip: { src: "iphone", from, speed },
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

  // 01 The technician's day (the phone on the right, words on the left). Times are seconds into
  // the iPhone recording (run 15, its slowed animations played back a little slower than the app by demo/warp.py);
  // `taps.json` has where each tap landed.
  P(
    // Mark Complete on the first stop (tap at 1.3 s): the card moves on to the next.
    rec(235.89),
    3.6,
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
    // The text button (0.5 s), the On My Way sheet up by 1.4 s.
    rec(244.4),
    3.4,
    { to: { layout: "right", focus: [0.5, 0.3], zoom: 1.12 } },
    C(...DAY, "One tap: On My Way."),
    {
      say: "omw",
      pop: [
        { rect: [0.041, 0.191, 0.959, 0.326], at: 1.75, hold: 1.0, lift: 9, r: 2.3 },
        { rect: [0.041, 0.355, 0.959, 0.405], at: 1.87, hold: 0.9, lift: 15, r: 3.6 },
      ],
    },
  ),
  P(
    // One answer by hand (0.6 s)...
    rec(274.78),
    1.5,
    { to: { layout: "right" } },
    C(...DAY, "Checklists in a few taps."),
    { say: "checklist" },
  ),
  P(
    // ...then the rest of the section at once (0.4 s): it folds to "All clear". Ends before
    // the Syncing banner comes down and moves the list.
    rec(281.01),
    1.0,
    { to: { layout: "right", raw: { dist: 370 } } },
    C(...DAY, "Checklists in a few taps."),
  ),
  P(
    // The finding typed; Major picked from the menu (0.8 s).
    rec(444.1),
    2.0,
    { to: { layout: "right", raw: { dist: 340, ty: 22 } } },
    C(...DAY, "Log each finding."),
  ),
  P(
    // A tap on the pool drops its pin (0.6 s).
    rec(467.49),
    1.8,
    { to: { layout: "right", focus: [0.5, 0.55], zoom: 1.2 } },
    C(...DAY, "Pin it on the pool."),
  ),
  P(
    // The second finding saved (0.4 s): the sheet slides away from the pool with both pins.
    rec(525.91),
    3.0,
    { to: { layout: "right", focus: [0.5, 0.4], zoom: 1.08 } },
    C(...DAY, "Every leak, at a glance."),
    { pop: [{ rect: [0.041, 0.349, 0.959, 0.613], at: 1.0, hold: 1.3, lift: 12, r: 2.8 }] },
  ),

  // 02 Reports
  P(
    // Write Draft (tap at 0.6 s) and its steps...
    rec(592.59),
    2.0,
    { to: { layout: "right" } },
    C(...REPORTS, "A written report in seconds."),
    { say: "report" },
  ),
  P(
    // ...the draft in (0.3 s)...
    rec(598.64),
    1.6,
    { to: { layout: "right", raw: { dist: 370 } } },
    C(...REPORTS, "A written report in seconds."),
  ),
  P(
    // ...and read down (a real-time finger drag, demo/iphone-realtime.json).
    rec(602.6),
    2.2,
    { to: { layout: "right", raw: { dist: 370 } } },
    C(...REPORTS, "A written report in seconds."),
  ),
  {
    kind: "phone",
    dur: 3,
    // From below the page's header (the shop's name and contacts) down to the pool diagram.
    clip: { src: "customer-report", scrollFrom: 780, scrollTo: 2900 },
    cam: { to: { layout: "right" } },
    caption: C(...REPORTS, "What the homeowner gets."),
  },

  // 03 Billing: a quote from the price book, sent with its link, then a check recorded on the
  // invoice.
  // The price book menu opens (tap at 0.2 s), a line is picked, Add Item: cut together, not
  // sped up.
  P(rec(700.3), 1.2, { to: { layout: "right" } }, C(...BILLING, "Quotes from your price book."), {
    say: "billing",
  }),
  P(rec(704.48), 1.4, { to: { layout: "right" } }, C(...BILLING, "Quotes from your price book.")),
  P(rec(710.78), 1.5, { to: { layout: "right" } }, C(...BILLING, "Quotes from your price book.")),
  // Send Quote (tap at 0.7 s) and Sending…, then the sent quote with its customer link.
  P(rec(727.45), 1.6, { to: { layout: "right" } }, C(...BILLING, "Sent with a link to sign.")),
  P(rec(733.51), 2.3, { to: { layout: "right" } }, C(...BILLING, "Sent with a link to sign."), {
    pop: [{ rect: [0.041, 0.15, 0.959, 0.478], at: 0.75, hold: 0.2, lift: 11, r: 2.6 }],
  }),
  // The payment recorded: the receipt sheet ("Paid in full."), then Send Receipt (tap at 0.5 s)
  // and the paid invoice.
  P(
    rec(793.11),
    2.1,
    { to: { focus: [0.5, 0.68], zoom: 1.35 }, over: 0.4 },
    C(...BILLING, "Paid on site, by check."),
  ),
  P(
    rec(805.71),
    2.4,
    { to: { focus: [0.5, 0.3], zoom: 1.35 }, over: 0.6 },
    C(...BILLING, "Paid on site, by check."),
    { pop: [{ rect: [0.041, 0.165, 0.959, 0.465], at: 1.0, hold: 0.3, lift: 11, r: 2.6 }] },
  ),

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
    C(...ROUTES, "Optimize: 16 min less driving."),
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
