// The demo film's edit (docs/plans/demo-video.md): every shot in order, how long it holds, which
// recording it shows and from where, how the camera moves, and the words on screen. Read by the
// frames page (demo/stage/film.js) and the render script.
//
// Shot kinds: "title", "agenda", "chapter" (navy card), "phone" (the iPhone app's recording),
// "web" (the website's recording in a browser window), "end".
// clip: { src, from (seconds into the recording), speed, url (web) }.
// cam: { from, to } poses: { layout: "right" | "left" | "center", focus: [u, v], zoom }.
// caption: { step, kicker, title, body, style: "side" | "over", side: "left" | "right" }.

const P = (src, from, dur, cam, caption, extra = {}) => ({
  kind: "phone",
  dur,
  clip: { src, from },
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
    dur: 5,
    say: "title",
    title: "Run the whole job <em>from one app.</em>",
    sub: "Sundeck Pro for leak detection and pool service companies.",
  },
  {
    kind: "agenda",
    dur: 5,
    say: "agenda",
    items: ["The tech’s day", "Reports", "Billing", "Customers", "Techs & routes"],
  },
  {
    kind: "chapter",
    dur: 3.2,
    n: "01",
    title: "The tech’s day",
    sub: "Everything a tech needs, in their pocket.",
  },
  P(
    "phone-placeholder",
    0,
    6,
    { from: { layout: "center", raw: { dist: 620 } }, to: { layout: "right" } },
    {
      step: "1",
      kicker: "Today",
      title: "The day, in order.",
      body: "Every stop with the drive time, gate codes and notes.",
    },
  ),
  P(
    "phone-placeholder",
    0,
    5,
    { to: { focus: [0.5, 0.3], zoom: 1.8 } },
    {
      step: "2",
      kicker: "On My Way",
      title: "One tap to text the customer.",
      body: "They get the tech’s name and arrival time.",
    },
  ),
  {
    kind: "chapter",
    dur: 3.2,
    n: "05",
    title: "Techs & routes",
    sub: "See every truck and move work in seconds.",
  },
  Wb(
    "office-today",
    0,
    8,
    "sundeckpro.com/today",
    { from: { raw: { dist: 640 } }, to: {} },
    {
      step: "1",
      kicker: "Today",
      title: "Where every tech is.",
      body: "Each tech’s current stop, live.",
    },
  ),
  Wb(
    "office-dispatch",
    1,
    9,
    "sundeckpro.com/schedule",
    { to: { focus: [0.4, 0.45], zoom: 1.35 } },
    {
      step: "2",
      kicker: "Schedule",
      title: "Drag a job onto a tech.",
      body: "Drive times update on the spot.",
    },
  ),
  {
    kind: "end",
    dur: 6,
    say: "end",
    title: "Less paperwork. <em>More pools.</em>",
    sub: "Try Sundeck Pro free for 14 days.",
  },
];

export function chapterTimes(list) {
  return list
    .filter((s) => s.kind === "chapter")
    .map((s) => ({ n: s.n, title: s.title, at: s.start }));
}
