// The demo film's frames (docs/plans/demo-video.md). One page draws any moment of the film:
// `await window.film.frame(seconds)` sets the 3D studio (the iPhone or the browser window, its
// screen showing the right frame of a real recording), the camera, and the type over it. The
// render script (demo/render.ts) steps through every frame and saves each picture.
//
// The edit (which recording, which part, the camera and the words) is demo/edit.js. Recordings
// are JPEG frames at 60 fps in build/demo/frames/<clip>/ (demo/prepare.ts makes them), and
// build/demo/clips.json says how many each has and where the website's mouse went.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildLaptop, buildPhone } from "./phone.js";
import { makePops } from "./pop.js";
import { shots } from "../edit.js";

const FPS = 60;
const W = 1920;
const H = 1080;
const ROOT = "/apps/video/build/demo";

const tokens = await (await fetch("/brand/tokens.json")).json();
const brand = tokens.color.brand;
const light = tokens.color.role.light;
const vars = {
  "--navy": brand.navy,
  "--water": brand.water,
  "--safety": brand.safety,
  "--safety-deep": brand.safetyDeep,
  "--concrete": brand.concrete,
  "--primary": light.primary,
  "--bg": light.bg,
  "--muted": light.textMuted,
};
for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);

const clips = await (await fetch(`${ROOT}/clips.json`)).json();

// Two versions of the film (owner, 2026-12-17): "voice" (narrated, its words captioned as they're
// spoken) and "music" (no voice; each shot's short headline instead). ?v=music picks the second.
const VERSION = new URLSearchParams(location.search).get("v") === "music" ? "music" : "voice";
document.documentElement.dataset.version = VERSION;
const words =
  VERSION === "voice" ? await fetch(`${ROOT}/words.json`).then((r) => (r.ok ? r.json() : {})) : {};

// ---------------------------------------------------------------------------
// The studio
// ---------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById("gl"),
  antialias: true,
  preserveDrawingBuffer: true,
  // The pop-outs' shadows fall only on the iPhone's screen (stencil 1, demo/stage/pop.js).
  stencil: true,
});
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(light.bg);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
const key = new THREE.DirectionalLight("#ffffff", 1.6);
key.position.set(-300, 400, 500);
scene.add(key);
scene.add(new THREE.AmbientLight("#ffffff", 0.4));

const camera = new THREE.PerspectiveCamera(24, W / H, 10, 5000);

/** A canvas-drawn soft shape as a texture (backdrop glow, shadows). */
function radial(size, stops) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The backdrop: the light role's background, a little brighter behind the subject.
const backdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 2400),
  new THREE.MeshBasicMaterial({
    map: radial(1024, [
      [0, "#ffffff"],
      [0.55, light.bg],
      [1, "#e4e8ee"],
    ]),
    toneMapped: false,
  }),
);
backdrop.position.z = -600;
scene.add(backdrop);

// The phone, its screen a canvas the recording's frames are drawn into.
const phoneCanvas = document.createElement("canvas");
phoneCanvas.width = 1206;
phoneCanvas.height = 2622;
const phoneTex = new THREE.CanvasTexture(phoneCanvas);
phoneTex.colorSpace = THREE.SRGBColorSpace;
phoneTex.anisotropy = 8;
const { phone, screenSize } = buildPhone(phoneTex);
const phoneRig = new THREE.Group();
phoneRig.add(phone);
scene.add(phoneRig);
const phoneShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(260, 300),
  new THREE.MeshBasicMaterial({
    map: radial(256, [
      [0, "rgba(18,38,58,0.28)"],
      [1, "rgba(18,38,58,0)"],
    ]),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }),
);
phoneShadow.position.set(18, -22, -60);
phoneRig.add(phoneShadow);
const pops = makePops(phone, phoneTex, screenSize);

// The laptop: the page's recording under a drawn menu bar and browser toolbar (owner,
// 2026-12-17: the website on a 3D MacBook, like the app on the 3D iPhone).
const MENU = 60;
const TOOLBAR = 104;
const TOP = MENU + TOOLBAR;
const webCanvas = document.createElement("canvas");
webCanvas.width = 2880;
webCanvas.height = 1800 + TOP;
const webTex = new THREE.CanvasTexture(webCanvas);
webTex.colorSpace = THREE.SRGBColorSpace;
webTex.anisotropy = 8;
const {
  group: laptop,
  base: laptopBase,
  size: winSize,
} = buildLaptop(
  webTex,
  302,
  webCanvas.width / webCanvas.height,
  new RoundedBoxGeometry(1, 1, 1, 2, 0.18),
);
const winRig = new THREE.Group();
winRig.add(laptop);
const winShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(560, 420),
  new THREE.MeshBasicMaterial({
    map: radial(256, [
      [0, "rgba(18,38,58,0.30)"],
      [0.6, "rgba(18,38,58,0.10)"],
      [1, "rgba(18,38,58,0)"],
    ]),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }),
);
// On the table under the base.
winShadow.rotation.x = -Math.PI / 2;
winShadow.position.set(0, -11, 105);
laptopBase.add(winShadow);
scene.add(winRig);

// ---------------------------------------------------------------------------
// Frames of the recordings
// ---------------------------------------------------------------------------

const cache = new Map();
async function frameOf(clip, index) {
  const info = clips[clip];
  if (!info) throw new Error(`No clip ${clip}`);
  const i = Math.max(1, Math.min(info.frames, index + 1));
  const url = info.still
    ? `${ROOT}/${info.still}`
    : `${ROOT}/frames/${clip}/${String(i).padStart(6, "0")}.jpg`;
  if (cache.has(url)) return cache.get(url);
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  if (cache.size > 6) {
    const [first] = cache.keys();
    cache.get(first).close?.();
    cache.delete(first);
  }
  cache.set(url, bmp);
  return bmp;
}

/** The Mac's menu bar (the site added to the Dock as an app) and the browser's toolbar. */
function drawToolbar(g, url) {
  const w = webCanvas.width;
  g.fillStyle = "#eef0f3";
  g.fillRect(0, 0, w, MENU);
  g.fillStyle = "#1d1f22";
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.font = "700 30px -apple-system, 'Public Sans', sans-serif";
  g.fillText("Sundeck Pro", 48, MENU / 2 + 1);
  g.font = "400 30px -apple-system, 'Public Sans', sans-serif";
  let x = 48 + g.measureText("Sundeck Pro").width + 18;
  g.font = "400 30px -apple-system, 'Public Sans', sans-serif";
  for (const item of ["File", "Edit", "View", "Window", "Help"]) {
    x += 30;
    g.fillText(item, x, MENU / 2 + 1);
    x += g.measureText(item).width;
  }
  g.textAlign = "right";
  g.fillText("Thu Dec 17  9:41 AM", w - 48, MENU / 2 + 1);

  const y0 = MENU;
  g.fillStyle = "#f7f8fa";
  g.fillRect(0, y0, w, TOOLBAR);
  g.fillStyle = "#e1e5ea";
  g.fillRect(0, y0 + TOOLBAR - 2, w, 2);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
    g.beginPath();
    g.arc(52 + i * 40, y0 + TOOLBAR / 2, 12, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  });
  const bw = 1040;
  const bx = (w - bw) / 2;
  g.fillStyle = "#e9ecf0";
  g.beginPath();
  g.roundRect(bx, y0 + 22, bw, TOOLBAR - 44, (TOOLBAR - 44) / 2);
  g.fill();
  g.fillStyle = "#46535f";
  g.font = "500 32px 'Public Sans'";
  g.textAlign = "center";
  g.fillText(url, w / 2, y0 + TOOLBAR / 2 + 1);
}

/** An iPhone status bar (9:41, signal, Wi-Fi, battery) over a web page shown on the phone. */
function drawStatusBar(g, h) {
  g.fillStyle = "#fff";
  g.fillRect(0, 0, phoneCanvas.width, h);
  g.fillStyle = "#000";
  g.font = "600 52px -apple-system, 'Public Sans', sans-serif";
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillText("9:41", 190, 92);
  const x = 900;
  for (let i = 0; i < 4; i++) g.fillRect(x + i * 20, 104 - (i + 1) * 9, 13, (i + 1) * 9);
  g.beginPath();
  for (const r of [34, 22, 10]) {
    g.moveTo(1020 + r * Math.cos(-2.3), 104 + r * Math.sin(-2.3));
    g.arc(1020, 104, r, -2.3, -0.84);
  }
  g.lineWidth = 8;
  g.strokeStyle = "#000";
  g.stroke();
  g.beginPath();
  g.roundRect(1068, 76, 76, 36, 11);
  g.lineWidth = 3;
  g.strokeStyle = "rgba(0,0,0,0.45)";
  g.stroke();
  g.beginPath();
  g.roundRect(1073, 81, 66, 26, 7);
  g.fill();
}

// Where each iPhone run tapped, as seconds into its recording and pixels of the 3x screen:
// build/demo/<run>/taps.json (demo/taps.py times each tap by the picture answering).
const tapsOf = {};
for (const src of ["iphone", "iphone-billing"])
  tapsOf[src] = await fetch(`${ROOT}/${src}/taps.json`).then((r) => (r.ok ? r.json() : []));

/** A soft touch ripple where a finger tapped, as the reference shows taps (iOS draws none). */
function drawTaps(g, taps, t) {
  for (const tap of taps) {
    const k = (t - tap.t) / 0.6;
    if (k < -0.25 || k > 1) continue;
    // A finger pad that presses in just before the tap, then a ring that spreads and fades.
    const press = k < 0 ? 1 + k * 4 : 1 - ease(clamp(k / 0.5));
    if (press > 0) {
      g.beginPath();
      g.arc(tap.x, tap.y, 46 + 6 * (1 - press), 0, Math.PI * 2);
      g.fillStyle = `rgba(18,38,58,${(0.2 * press).toFixed(3)})`;
      g.fill();
    }
    if (k > 0) {
      const e = ease(k);
      g.beginPath();
      g.arc(tap.x, tap.y, 50 + 90 * e, 0, Math.PI * 2);
      g.lineWidth = 7 * (1 - e) + 1;
      g.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - e)).toFixed(3)})`;
      g.stroke();
      g.lineWidth = 2;
      g.strokeStyle = `rgba(18,38,58,${(0.25 * (1 - e)).toFixed(3)})`;
      g.stroke();
    }
  }
}

/** The pointer where the recording's mouse was, and a ring for a recent click. */
function drawPointer(g, track, t) {
  if (!track?.length) return;
  let p = track[0];
  for (const s of track) {
    if (s.t <= t) p = s;
    else break;
  }
  // Between two samples of a glide, interpolate.
  const next = track.find((s) => s.t > t && !s.down);
  let x = p.x;
  let y = p.y;
  if (next && next.t - p.t < 0.1) {
    const k = (t - p.t) / (next.t - p.t);
    x += (next.x - x) * k;
    y += (next.y - y) * k;
  }
  for (const s of track) {
    if (!s.down || s.t > t || t - s.t > 0.5) continue;
    const k = (t - s.t) / 0.5;
    g.beginPath();
    g.arc(s.x, s.y + TOP, 26 + 34 * k, 0, Math.PI * 2);
    g.fillStyle = `rgba(31,111,174,${0.25 * (1 - k)})`;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = `rgba(31,111,174,${0.8 * (1 - k)})`;
    g.stroke();
  }
  g.save();
  g.translate(x, y + TOP);
  g.scale(2.1, 2.1);
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  const arrow = new Path2D("M0 0 L0 19 L5 14.5 L8.5 22 L12 20.5 L8.6 13.2 L15 13 Z");
  g.fillStyle = "#111";
  g.fill(arrow);
  g.shadowColor = "transparent";
  g.lineWidth = 1.5;
  g.strokeStyle = "#fff";
  g.lineJoin = "round";
  g.stroke(arrow);
  g.restore();
}

// ---------------------------------------------------------------------------
// Timing and motion
// ---------------------------------------------------------------------------

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const is3D = (s) => s && (s.kind === "phone" || s.kind === "web");

// In the voiceover version, shots that speak hold at least as long as their line: it starts `lead` seconds in and the
// shot runs `tail` seconds past its end.
const voice = await fetch(`${ROOT}/voice.json`).then((r) => (r.ok ? r.json() : {}));
const LEAD = 0.5;
const TAIL = 0.7;
let start = 0;
for (const s of shots) {
  // The music version keeps the edit's own timing (owner, 2026-12-17: focus on that one).
  if (VERSION === "voice" && s.say && voice[s.say] && !s.free)
    s.dur = Math.max(s.dur, (s.lead ?? LEAD) + voice[s.say] + (s.tail ?? TAIL));
  s.start = start;
  start += s.dur;
}
export const total = start;

// Shots in a row with the same caption share it: it stays up across the cut, and is built once
// (keyed by its first shot).
shots.forEach((s, i) => {
  const prev = shots[i - 1];
  const same =
    prev &&
    s.caption &&
    prev.caption &&
    prev.caption.title === s.caption.title &&
    prev.kind === s.kind;
  s.capFirst = same ? prev.capFirst : i;
  const first = shots[s.capFirst];
  first.capDur = s.start + s.dur - first.start;
});

// The spoken lines, with where their captions sit (chosen by the shot each starts in, so a
// line that runs over a cut stays put).
const spoken = shots
  .filter((s) => s.say && voice[s.say])
  .map((s) => {
    const begin = s.start + (s.lead ?? LEAD);
    const place =
      s.kind === "title"
        ? "bottom plain"
        : s.kind === "web"
          ? "bottom"
          : s.caption?.side === "right"
            ? "side right"
            : "side";
    return {
      key: s.say,
      start: begin,
      end: begin + voice[s.say],
      place,
      silent: s.kind === "logo",
    };
  });
/** A shot that's on screen while a line is spoken shows the line instead of its headline. */
const speaks = (s) =>
  VERSION === "voice" &&
  spoken.some((l) => !l.silent && l.start < s.start + s.dur && l.end > s.start);

/** The film's timing, for the score (demo/score.py). */
function timeline() {
  return {
    total,
    title_end: shots.find(is3D)?.start ?? 0,
    end_start: shots.find((s) => s.kind === "logo")?.start ?? total - 6,
    lines: shots
      .filter((s) => s.say && voice[s.say])
      .map((s) => ({
        start: +(s.start + (s.lead ?? LEAD)).toFixed(3),
        file: `build/demo/voice/${s.say}.wav`,
      })),
  };
}

/** Camera poses: where the subject sits and how the camera frames it. */
const BASE_DIST = 400;
function pose(p = {}, kind) {
  const isWeb = kind === "web";
  const base = { tx: 0, ty: 0, dist: isWeb ? 500 : BASE_DIST, yaw: 0, pitch: 0, roll: 0 };
  const layout = p.layout ?? (isWeb ? "center" : "right");
  if (layout === "right") Object.assign(base, { tx: -56, yaw: -0.24, pitch: 0.035 });
  if (layout === "left") Object.assign(base, { tx: 56, yaw: 0.24, pitch: 0.035 });
  if (layout === "center") Object.assign(base, { yaw: isWeb ? -0.03 : -0.08, pitch: 0.02 });
  if (p.focus) {
    // Push in on a point of the screen (u, v from the top left, 0–1).
    const [u, v] = p.focus;
    const size = isWeb ? winSize : screenSize;
    // The layout's sideways offset stays, scaled with the zoom, so the words keep their side.
    base.tx = (u - 0.5) * size.w + base.tx / (p.zoom ?? 1.6);
    base.ty = (0.5 - v) * size.h;
    base.dist = base.dist / (p.zoom ?? 1.6);
    base.yaw *= 0.4;
    base.pitch *= 0.4;
  }
  return { ...base, ...(p.raw ?? {}) };
}

// The camera never stops between shots: each run of iPhone (or browser) shots is one smooth
// curve through every shot's end pose (monotone cubic, so it never overshoots), still only at
// the run's two ends.
const runs = [];
shots.forEach((s, i) => {
  if (!is3D(s)) return;
  const last = runs.at(-1);
  if (last && last.kind === s.kind && last.idx.at(-1) === i - 1) last.idx.push(i);
  else runs.push({ kind: s.kind, idx: [i] });
});
for (const run of runs) {
  const first = shots[run.idx[0]];
  let p = pose(first.cam?.from ?? first.cam?.to ?? {}, run.kind);
  // `pre`: the first shot's camera starts moving that long before the shot (under the title).
  run.keys = [{ t: first.start - (first.cam?.pre ?? 0), p }];
  for (const i of run.idx) {
    const s = shots[i];
    // `delay`: hold the pose that long first; `over`: arrive that soon, then hold.
    if (s.cam?.delay) run.keys.push({ t: s.start + s.cam.delay, p });
    if (s.cam?.to) p = pose(s.cam.to, run.kind);
    if (s.cam?.over) run.keys.push({ t: s.start + s.cam.over, p });
    run.keys.push({ t: s.start + s.dur, p });
  }
  run.start = run.keys[0].t;
  run.end = run.keys.at(-1).t;
  // Fritsch–Carlson tangents, per value.
  const k = run.keys;
  run.m = k.map((_, j) => {
    const m = {};
    for (const key of Object.keys(k[0].p)) {
      if (j === 0 || j === k.length - 1) {
        m[key] = 0;
        continue;
      }
      const d0 = (k[j].p[key] - k[j - 1].p[key]) / (k[j].t - k[j - 1].t || 1);
      const d1 = (k[j + 1].p[key] - k[j].p[key]) / (k[j + 1].t - k[j].t || 1);
      // The harmonic mean of the two slopes keeps the curve monotone.
      m[key] = d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1);
    }
    return m;
  });
}

function trackPose(run, t) {
  const k = run.keys;
  if (t <= k[0].t) return { ...k[0].p };
  if (t >= k.at(-1).t) return { ...k.at(-1).p };
  let j = 0;
  while (j < k.length - 2 && t > k[j + 1].t) j++;
  const h = k[j + 1].t - k[j].t || 1;
  const x = (t - k[j].t) / h;
  const h00 = 2 * x ** 3 - 3 * x ** 2 + 1;
  const h10 = x ** 3 - 2 * x ** 2 + x;
  const h01 = -2 * x ** 3 + 3 * x ** 2;
  const h11 = x ** 3 - x ** 2;
  const o = {};
  for (const key of Object.keys(k[j].p))
    o[key] =
      h00 * k[j].p[key] +
      h10 * h * run.m[j][key] +
      h01 * k[j + 1].p[key] +
      h11 * h * run.m[j + 1][key];
  return o;
}

const mixPose = (a, b, k) =>
  Object.fromEntries(Object.keys(a).map((key) => [key, lerp(a[key], b[key], k)]));

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

const overlay = document.getElementById("overlay");
const built = new Map();
function el(html) {
  const d = document.createElement("div");
  d.innerHTML = html.trim();
  return d.firstElementChild;
}

function overlayFor(shot, i) {
  if (built.has(i)) return built.get(i);
  const nodes = [];
  if (shot.caption) {
    const c = shot.caption;
    // While a line is spoken, the caption is just the chapter's label (the words go under it).
    const label = speaks(shot);
    // Over the browser the spoken words have their own glass pill; the label would cover the page.
    if (label && c.style === "over") {
      built.set(i, nodes);
      return nodes;
    }
    const cls = [
      "caption",
      c.style === "over" ? "over" : "",
      c.side === "right" ? "right" : "",
      label ? "label" : "",
      VERSION === "music" ? "big" : "",
    ].join(" ");
    nodes.push(
      el(`<div class="${cls}">
        ${c.step ? `<div class="kicker"><span class="num">${c.step}</span>${c.kicker ?? ""}</div>` : ""}
        ${label ? "" : `<h2>${c.title}</h2>`}
        ${c.body ? `<p>${c.body}</p>` : ""}
      </div>`),
    );
  }
  if (shot.kind === "title") {
    nodes.push(
      el(`<div class="title"><img src="/brand/logo/sundeck-logo.svg"/>
        <h1>${shot.title}</h1>${VERSION === "voice" ? "" : `<p>${shot.sub ?? ""}</p>`}</div>`),
    );
  }
  if (shot.kind === "logo") {
    // The wordmark is the real logo's, with its mark cropped off (the 3D mark is beside it).
    nodes.push(
      el(`<div class="end">
        <div class="wordmark"><img src="/brand/logo/sundeck-logo.svg"/></div>
        <p class="tag">${shot.tagline}</p>
        <div class="cta-row"><span class="cta">Start Free Trial</span><span class="url">sundeckpro.com</span></div>
        <div class="badges"><img src="/apps/web/public/badges/app-store.svg" alt="Download on the App Store"/><img src="/apps/web/public/badges/google-play.png" alt="Get it on Google Play"/></div>
      </div>`),
    );
  }
  built.set(i, nodes);
  return nodes;
}

/** Fades and lifts an overlay's children in at the start of its shot and out at its end. */
function animateIn(node, local, dur, { delay = 0.3, out = 0.4, stagger = 0.1 } = {}) {
  // A card with its own glass (over the browser) fades as one, so it never shows empty.
  const whole = node.classList.contains("title") || node.classList.contains("over");
  const kids = whole ? [node] : [...node.children];
  kids.forEach((k, j) => {
    const a = ease(clamp((local - delay - j * stagger) / 0.6));
    const b = ease(clamp((dur - local) / out));
    k.style.opacity = Math.min(a, b).toFixed(3);
    k.style.transform = `translateY(${((1 - a) * 22 - (1 - b) * 10).toFixed(1)}px)`;
  });
}

// The closing shot's clip, drawn on a 2D canvas over the studio.
const logoCanvas = document.createElement("canvas");
logoCanvas.width = W;
logoCanvas.height = H;
logoCanvas.className = "logo-clip";
const CARD = { x: 210, y: 150, w: 700, h: 780, r: 56 };

async function drawLogo(shot, local) {
  const g = logoCanvas.getContext("2d");
  g.clearRect(0, 0, W, H);
  const L = shot.layout ?? { full: 1.6, shrink: 1.3 };
  const k = ease(clamp((local - L.full) / L.shrink));
  const rect = {
    x: lerp(0, CARD.x, k),
    y: lerp(0, CARD.y, k),
    w: lerp(W, CARD.w, k),
    h: lerp(H, CARD.h, k),
    r: lerp(0, CARD.r, k),
  };
  const bmp = await frameOf(shot.clip.src, Math.floor(((shot.clip.from ?? 0) + local) * FPS));
  // A soft shadow under the card as it lands.
  if (k > 0) {
    g.save();
    g.shadowColor = `rgba(18,38,58,${0.28 * k})`;
    g.shadowBlur = 80;
    g.shadowOffsetY = 30;
    g.fillStyle = "#fff";
    g.beginPath();
    g.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
    g.fill();
    g.restore();
  }
  g.save();
  g.beginPath();
  g.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
  g.clip();
  // Cover the rectangle from the clip's centre (the mark sits in the middle).
  const scale = Math.max(rect.w / bmp.width, rect.h / bmp.height);
  const sw = rect.w / scale;
  const sh = rect.h / scale;
  g.drawImage(
    bmp,
    (bmp.width - sw) / 2,
    (bmp.height - sh) / 2,
    sw,
    sh,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
  );
  g.restore();
  logoCanvas.style.opacity = ease(clamp(local / 0.7)).toFixed(3);
}

// The voiceover's words, a short phrase at a time: the word being said in water blue, the ones
// before it in navy, the ones still to come faint.
const say = document.createElement("div");
say.className = "say";
let sayKey = "";
function phrases(list) {
  const out = [];
  let cur = [];
  for (const w of list) {
    cur.push(w);
    if (cur.length >= 5 || /[,.:;!?]$/.test(w.w)) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  // A one-word tail joins the phrase before it.
  if (out.length > 1 && out.at(-1).length === 1) out.at(-2).push(...out.pop());
  return out;
}
function drawSay(t, keep) {
  if (VERSION !== "voice") return;
  const line = spoken.find((l) => !l.silent && t >= l.start - 0.1 && t < l.end + 0.7);
  if (!line || !words[line.key]) return;
  const lt = t - line.start;
  const groups = phrases(words[line.key]);
  let g = 0;
  while (g + 1 < groups.length && groups[g + 1][0].s - 0.05 <= lt) g++;
  const group = groups[g];
  const key = `${line.key}:${g}`;
  if (key !== sayKey) {
    say.className = `say ${line.place}`;
    say.innerHTML = `<span class="in">${group.map((w) => `<span class="w">${w.w}</span>`).join(" ")}</span>`;
    sayKey = key;
  }
  const spans = say.querySelectorAll(".w");
  // The word being said: the last that has started.
  let now = -1;
  group.forEach((w, j) => {
    if (w.s - 0.04 <= lt) now = j;
  });
  // The phrase lifts in as a whole (so it never shifts as it fills); words not yet said wait
  // faint, then turn solid as they're said.
  const enter = ease(clamp((lt - (group[0].s - 0.18)) / 0.25));
  say.firstElementChild.style.transform = `translateY(${((1 - enter) * 16).toFixed(1)}px)`;
  say.firstElementChild.style.opacity = enter.toFixed(3);
  group.forEach((w, j) => {
    const k = ease(clamp((lt - (w.s - 0.05)) / 0.14));
    const span = spans[j];
    span.style.opacity = (0.28 + 0.72 * k).toFixed(3);
    span.classList.toggle("now", j === now && lt < w.e + 0.25);
  });
  // The whole caption fades out after the line.
  say.style.opacity = (1 - ease(clamp((lt - (line.end - line.start) - 0.25) / 0.45))).toFixed(3);
  keep.add(say);
  if (!say.isConnected) overlay.appendChild(say);
}

// ---------------------------------------------------------------------------
// One frame
// ---------------------------------------------------------------------------

function shotAt(t) {
  let i = shots.findIndex((s) => t >= s.start && t < s.start + s.dur);
  if (i < 0) i = shots.length - 1;
  return i;
}

/** Where shot i's recording is at film time t (it keeps playing a little past its ends). */
function clipTime(s, t) {
  const local = clamp(t - s.start, -0.01, s.dur + 1.5);
  return Math.max(0, (s.clip.from ?? 0) + local * (s.clip.speed ?? 1));
}

/** Two shots in a row show one continuous stretch of the same recording. */
function continuous(a, b) {
  return (
    a.clip.src === b.clip.src &&
    Math.abs((a.clip.from ?? 0) + a.dur * (a.clip.speed ?? 1) - (b.clip.from ?? 0)) < 0.25
  );
}

async function paintPhone(s, t) {
  const g = phoneCanvas.getContext("2d");
  const clip = s.clip;
  const bmp = await frameOf(clip.src, Math.floor(clipTime(s, t) * FPS));
  if (clips[clip.src].still) {
    // A customer page on the homeowner's phone: one tall picture, scrolled.
    const local = t - s.start;
    const scroll = lerp(
      clip.scrollFrom ?? 0,
      clip.scrollTo ?? 0,
      ease(clamp((local - 0.6) / (s.dur - 1.0))),
    );
    const h = Math.min(bmp.height - scroll, bmp.width * (phoneCanvas.height / phoneCanvas.width));
    g.fillStyle = "#fff";
    g.fillRect(0, 0, phoneCanvas.width, phoneCanvas.height);
    const top = 162;
    g.drawImage(
      bmp,
      0,
      scroll,
      bmp.width,
      h,
      0,
      top,
      phoneCanvas.width,
      h * (phoneCanvas.width / bmp.width),
    );
    drawStatusBar(g, top);
  } else {
    g.drawImage(bmp, 0, 0, phoneCanvas.width, phoneCanvas.height);
    if (tapsOf[clip.src]) drawTaps(g, tapsOf[clip.src], clipTime(s, t));
  }
}

async function paintWeb(s, t) {
  const g = webCanvas.getContext("2d");
  const clip = s.clip;
  const srcT = clipTime(s, t);
  const bmp = await frameOf(clip.src, Math.floor(srcT * FPS));
  drawToolbar(g, clip.url ?? "sundeckpro.com");
  if (clips[clip.src].still) {
    const local = t - s.start;
    const scroll = lerp(clip.scrollFrom ?? 0, clip.scrollTo ?? 0, ease(clamp(local / s.dur)));
    g.drawImage(bmp, 0, scroll, bmp.width, bmp.width * (1800 / 2880), 0, TOP, 2880, 1800);
  } else {
    g.drawImage(bmp, 0, TOP, 2880, 1800);
    drawPointer(g, clips[clip.src].pointer, srcT);
  }
}

/** Paints run's screen at time t, dissolving from the previous shot's picture over a jump. */
async function paintRun(run, t) {
  const paint = run.kind === "phone" ? paintPhone : paintWeb;
  const canvas = run.kind === "phone" ? phoneCanvas : webCanvas;
  let j = run.idx.findIndex((i) => t < shots[i].start + shots[i].dur);
  if (j < 0) j = run.idx.length - 1;
  const s = shots[run.idx[j]];
  const prev = j > 0 ? shots[run.idx[j - 1]] : null;
  const X = 0.4;
  const local = t - s.start;
  if (prev && local < X && !continuous(prev, s)) {
    await paint(prev, t);
    const g = canvas.getContext("2d");
    const keep = document.createElement("canvas");
    keep.width = canvas.width;
    keep.height = canvas.height;
    keep.getContext("2d").drawImage(canvas, 0, 0);
    await paint(s, t);
    g.save();
    g.globalAlpha = 1 - ease(clamp(local / X));
    g.drawImage(keep, 0, 0);
    g.restore();
  } else await paint(s, t);
  (run.kind === "phone" ? phoneTex : webTex).needsUpdate = true;
}

/** Places a rig for pose p, with an extra slide sideways (transitions) and the slow drift. */
function place(rig, p, t, slide = 0) {
  const drift = Math.sin(t * 0.55) * 0.012;
  rig.visible = true;
  rig.rotation.set(p.pitch + Math.sin(t * 0.4) * 0.006, p.yaw + drift - slide * 0.45, p.roll);
  rig.position.set(slide * (0.4 * p.dist + 190), Math.sin(t * 0.7) * 0.8, 0);
}

const TR = 1.1; // seconds a move between the iPhone and the browser takes
async function frame(t) {
  const i = shotAt(t);
  const shot = shots[i];
  const local = t - shot.start;
  phoneRig.visible = false;
  winRig.visible = false;

  // Which run (or two, mid-move) is on screen.
  let a = runs.find((r) => t >= r.start && t < r.end);
  const boundary = runs.find(
    (r, j) => j > 0 && runs[j - 1].end === r.start && Math.abs(t - r.start) < TR / 2,
  );
  const logo = shot.kind === "logo" ? shot : null;
  if (boundary) {
    const from = runs[runs.indexOf(boundary) - 1];
    const k = ease(clamp((t - (boundary.start - TR / 2)) / TR));
    const pa = trackPose(from, t);
    const pb = trackPose(boundary, t);
    const cam = mixPose(pa, pb, k);
    camera.position.set(cam.tx, cam.ty, cam.dist);
    camera.lookAt(cam.tx, cam.ty, 0);
    const ra = from.kind === "phone" ? phoneRig : winRig;
    const rb = boundary.kind === "phone" ? phoneRig : winRig;
    place(ra, pa, t, -k);
    place(rb, pb, t, 1 - k);
    await paintRun(from, t);
    await paintRun(boundary, t);
  } else {
    // During the first moments of the closing shot, the last run stays under the dissolve.
    if (!a && logo && local < 0.8) a = runs.find((r) => r.end === shot.start);
    if (a) {
      const p = trackPose(a, t);
      camera.position.set(p.tx, p.ty, p.dist);
      camera.lookAt(p.tx, p.ty, 0);
      place(a.kind === "phone" ? phoneRig : winRig, p, t);
      await paintRun(a, t);
    }
  }
  // The shot's pop-outs, and the phone leaning a little into them.
  const lifted =
    shot.kind === "phone" && phoneRig.visible
      ? pops.update(shot.pop, local, shot.dur)
      : pops.update();
  if (lifted > 0) {
    phoneRig.rotation.y += (shot.lean ?? 0.07) * lifted;
    phoneRig.rotation.x -= 0.03 * lifted;
  }
  renderer.render(scene, camera);

  // The type, and the closing clip.
  const keep = new Set();
  const show = (nodes, l, d, opts) => {
    for (const n of nodes) {
      keep.add(n);
      if (!n.isConnected) overlay.appendChild(n);
      animateIn(n, l, d, opts);
    }
  };
  if (logo) {
    keep.add(logoCanvas);
    if (!logoCanvas.isConnected) overlay.prepend(logoCanvas);
    await drawLogo(logo, local);
    const L = logo.layout ?? { full: 1.6, shrink: 1.3 };
    show(overlayFor(shot, i), local, shot.dur + 10, {
      delay: L.full + L.shrink * 0.6,
      stagger: 0.14,
    });
  } else {
    const first = shots[shot.capFirst ?? i];
    show(
      overlayFor(first, shot.capFirst ?? i),
      t - first.start,
      first.capDur ?? shot.dur,
      shot.kind === "title" ? { delay: 0.2, out: 0.6 } : {},
    );
  }
  drawSay(t, keep);
  for (const n of [...overlay.children]) if (!keep.has(n)) n.remove();
  await document.fonts.ready;
}

window.film = { frame, total, fps: FPS, timeline };
window.filmReady = true;
