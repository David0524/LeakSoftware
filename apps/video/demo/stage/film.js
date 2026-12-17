// The demo film's frames (docs/plans/demo-video.md). One page draws any moment of the film:
// `await window.film.frame(seconds)` sets the 3D studio (the iPhone or the browser window, its
// screen showing the right frame of a real recording), the camera, and the type over it. The
// render script (demo/render.ts) steps through every frame and saves each picture.
//
// The edit (which recording, which part, the camera and the words) is demo/edit.js. Recordings
// are JPEG frames at 30 fps in build/demo/frames/<clip>/ (demo/prepare.ts makes them), and
// build/demo/clips.json says how many each has and where the website's mouse went.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildPhone, buildWindow } from "./phone.js";
import { shots, chapterTimes } from "../edit.js";

const FPS = 30;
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
  "--concrete": brand.concrete,
  "--primary": light.primary,
  "--bg": light.bg,
  "--muted": light.textMuted,
};
for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);

const clips = await (await fetch(`${ROOT}/clips.json`)).json();

// ---------------------------------------------------------------------------
// The studio
// ---------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById("gl"),
  antialias: true,
  preserveDrawingBuffer: true,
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

// The browser window: the page's recording under a drawn toolbar.
const TOOLBAR = 112;
const webCanvas = document.createElement("canvas");
webCanvas.width = 2880;
webCanvas.height = 1800 + TOOLBAR;
const webTex = new THREE.CanvasTexture(webCanvas);
webTex.colorSpace = THREE.SRGBColorSpace;
webTex.anisotropy = 8;
const WIN_W = 300;
const { group: win, size: winSize } = buildWindow(
  webTex,
  WIN_W,
  webCanvas.width / webCanvas.height,
);
const winRig = new THREE.Group();
winRig.add(win);
const winShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(480, 340),
  new THREE.MeshBasicMaterial({
    map: radial(256, [
      [0, "rgba(18,38,58,0.22)"],
      [1, "rgba(18,38,58,0)"],
    ]),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }),
);
winShadow.position.set(10, -26, -80);
winRig.add(winShadow);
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

function drawToolbar(g, url) {
  g.fillStyle = "#f6f7f9";
  g.fillRect(0, 0, webCanvas.width, TOOLBAR);
  g.fillStyle = "#e3e7ec";
  g.fillRect(0, TOOLBAR - 2, webCanvas.width, 2);
  const dots = ["#ff5f57", "#febc2e", "#28c840"];
  dots.forEach((c, i) => {
    g.beginPath();
    g.arc(56 + i * 44, TOOLBAR / 2, 14, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  });
  const bw = 1100;
  const bx = (webCanvas.width - bw) / 2;
  g.fillStyle = "#e9ecf0";
  g.beginPath();
  g.roundRect(bx, 26, bw, TOOLBAR - 52, (TOOLBAR - 52) / 2);
  g.fill();
  g.fillStyle = "#46535f";
  g.font = "500 34px 'Public Sans'";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(url, webCanvas.width / 2, TOOLBAR / 2 + 1);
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
    g.arc(s.x, s.y + TOOLBAR, 26 + 34 * k, 0, Math.PI * 2);
    g.fillStyle = `rgba(31,111,174,${0.25 * (1 - k)})`;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = `rgba(31,111,174,${0.8 * (1 - k)})`;
    g.stroke();
  }
  g.save();
  g.translate(x, y + TOOLBAR);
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

// Shots that speak hold at least as long as their line: it starts `lead` seconds in and the
// shot runs `tail` seconds past its end.
const voice = await fetch(`${ROOT}/voice.json`).then((r) => (r.ok ? r.json() : {}));
const LEAD = 0.6;
const TAIL = 0.9;
let start = 0;
for (const s of shots) {
  if (s.say && voice[s.say])
    s.dur = Math.max(s.dur, (s.lead ?? LEAD) + voice[s.say] + (s.tail ?? TAIL));
  s.start = start;
  start += s.dur;
}
export const total = start;

/** The film's timing, for the score (demo/score.py). */
function timeline() {
  const at = (k) => shots.find((s) => s.kind === k);
  return {
    total,
    title_end: (at("agenda")?.start ?? 0) + (at("agenda")?.dur ?? 0),
    end_start: at("end")?.start ?? total - 6,
    chapters: shots.filter((s) => s.kind === "chapter").map((s) => s.start),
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
  const base = {
    // Where the camera looks (world mm) and how far it is.
    tx: 0,
    ty: 0,
    dist: isWeb ? 500 : BASE_DIST,
    // The subject's turn.
    yaw: 0,
    pitch: 0,
    roll: 0,
  };
  const layout = p.layout ?? (isWeb ? "center" : "right");
  if (layout === "right") Object.assign(base, { tx: -56, yaw: -0.24, pitch: 0.035 });
  if (layout === "left") Object.assign(base, { tx: 56, yaw: 0.24, pitch: 0.035 });
  if (layout === "center") Object.assign(base, { yaw: isWeb ? -0.03 : -0.08, pitch: 0.02 });
  if (p.focus) {
    // Push in on a point of the screen (u, v from the top left, 0–1).
    const [u, v] = p.focus;
    const zoom = p.zoom ?? 1.6;
    const size = isWeb ? winSize : screenSize;
    base.tx = (u - 0.5) * size.w;
    base.ty = (0.5 - v) * size.h * (isWeb ? 1 : 1);
    base.dist = base.dist / zoom;
    base.yaw *= 0.4;
    base.pitch *= 0.4;
  }
  return { ...base, ...(p.raw ?? {}) };
}

function mixPose(a, b, k) {
  const o = {};
  for (const key of Object.keys(a)) o[key] = lerp(a[key], b[key], k);
  return o;
}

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
    const cls = [
      "caption",
      c.style === "over" ? "over" : "",
      c.side === "right" ? "right" : "",
    ].join(" ");
    nodes.push(
      el(`<div class="${cls}">
        ${c.step ? `<div class="kicker"><span class="num">${c.step}</span>${c.kicker ?? ""}</div>` : ""}
        <h2>${c.title}</h2>
        ${c.body ? `<p>${c.body}</p>` : ""}
      </div>`),
    );
  }
  if (shot.kind === "chapter") {
    nodes.push(
      el(
        `<div class="chapter"><div class="n">${shot.n}</div><h1>${shot.title}</h1>${
          shot.sub ? `<p>${shot.sub}</p>` : ""
        }<div class="rule"></div></div>`,
      ),
    );
  }
  if (shot.kind === "title") {
    nodes.push(
      el(`<div class="title"><img src="/brand/logo/sundeck-logo.svg" onerror="this.style.display='none'"/>
        <h1>${shot.title}</h1><p>${shot.sub ?? ""}</p></div>`),
    );
  }
  if (shot.kind === "agenda") {
    nodes.push(
      el(
        `<div class="agenda">${shot.items
          .map((t, k) => `<div class="item"><b>0${k + 1}</b><span>${t}</span></div>`)
          .join("")}</div>`,
      ),
    );
  }
  if (shot.kind === "end") {
    nodes.push(
      el(`<div class="title"><img src="/brand/logo/sundeck-logo.svg" onerror="this.style.display='none'"/>
        <h1>${shot.title}</h1><p>${shot.sub ?? ""}</p>
        <div class="cta">Start Free Trial</div><div class="url">sundeckpro.com</div></div>`),
    );
  }
  built.set(i, nodes);
  return nodes;
}

/** Fades and slides an overlay's children in at the start of its shot and out at the end. */
function animateIn(node, local, dur, { delay = 0.35, out = 0.45 } = {}) {
  const kids =
    node.classList.contains("chapter") || node.classList.contains("caption")
      ? [...node.children]
      : [node];
  kids.forEach((k, j) => {
    const a = ease(clamp((local - delay - j * 0.12) / 0.7));
    const b = ease(clamp((dur - local) / out));
    const v = Math.min(a, b);
    k.style.opacity = v.toFixed(3);
    k.style.transform = `translateY(${((1 - a) * 26).toFixed(1)}px)`;
  });
}

// ---------------------------------------------------------------------------
// One frame
// ---------------------------------------------------------------------------

function shotAt(t) {
  let i = shots.findIndex((s) => t >= s.start && t < s.start + s.dur);
  if (i < 0) i = shots.length - 1;
  return i;
}

/** The pose a 3D shot starts and ends with (a shot with no `from` starts where the last one ended). */
function posesOf(i) {
  const s = shots[i];
  const to = pose(s.cam?.to ?? s.cam?.from ?? {}, s.kind);
  let from;
  if (s.cam?.from) from = pose(s.cam.from, s.kind);
  else {
    const prev = shots[i - 1];
    from = prev && prev.kind === s.kind ? posesOf(i - 1).to : to;
  }
  return { from, to };
}

async function frame(t) {
  const i = shotAt(t);
  const shot = shots[i];
  const local = t - shot.start;

  // The 3D subject of this moment: this shot's, or for a card, the next 3D shot's opening.
  let subject = shot;
  let subjectIndex = i;
  if (shot.kind !== "chapter" && !["phone", "web"].includes(shot.kind)) {
    subject = null;
  } else if (shot.kind === "chapter") {
    const j = shots.findIndex((s, k) => k > i && ["phone", "web"].includes(s.kind));
    subjectIndex = j;
    subject = shots[j];
  }

  phoneRig.visible = subject?.kind === "phone";
  winRig.visible = subject?.kind === "web";

  if (subject) {
    const sLocal = subject === shot ? local : 0;
    const { from, to } = posesOf(subjectIndex);
    const k = subject.cam?.hold
      ? 0
      : ease(clamp((sLocal - (subject.cam?.delay ?? 0)) / (subject.cam?.over ?? subject.dur)));
    const p = mixPose(from, to, k);
    // A slow breath of motion, so nothing is ever frozen.
    const drift = Math.sin(t * 0.55) * 0.012;
    const rig = subject.kind === "phone" ? phoneRig : winRig;
    rig.rotation.set(p.pitch + Math.sin(t * 0.4) * 0.006, p.yaw + drift, p.roll);
    rig.position.y = Math.sin(t * 0.7) * 0.8;
    camera.position.set(p.tx, p.ty, p.dist);
    camera.lookAt(p.tx, p.ty, 0);

    // The screen's picture.
    const clip = subject.clip;
    const srcT = (clip.from ?? 0) + sLocal * (clip.speed ?? 1);
    const bmp = await frameOf(clip.src, Math.floor(srcT * FPS));
    if (subject.kind === "phone") {
      const g = phoneCanvas.getContext("2d");
      if (clips[clip.src].still) {
        // A customer page on the homeowner's phone: one tall picture, scrolled.
        const scroll = lerp(
          clip.scrollFrom ?? 0,
          clip.scrollTo ?? 0,
          ease(clamp((sLocal - 0.8) / (subject.dur - 1.6))),
        );
        const h = Math.min(
          bmp.height - scroll,
          bmp.width * (phoneCanvas.height / phoneCanvas.width),
        );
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
      } else g.drawImage(bmp, 0, 0, phoneCanvas.width, phoneCanvas.height);
      phoneTex.needsUpdate = true;
    } else {
      const g = webCanvas.getContext("2d");
      drawToolbar(g, clip.url ?? "sundeckpro.com");
      if (clips[clip.src].still) {
        // A tall picture scrolled (a customer page).
        const scroll = lerp(
          clip.scrollFrom ?? 0,
          clip.scrollTo ?? 0,
          ease(clamp(sLocal / subject.dur)),
        );
        g.drawImage(bmp, 0, scroll, bmp.width, bmp.width * (1800 / 2880), 0, TOOLBAR, 2880, 1800);
      } else {
        g.drawImage(bmp, 0, TOOLBAR, 2880, 1800);
        drawPointer(g, clips[clip.src].pointer, srcT);
      }
      webTex.needsUpdate = true;
    }
  }

  // Cards cover the studio with their own backgrounds.
  scene.background.set(shot.kind === "chapter" ? brand.navy : light.bg);
  renderer.render(scene, camera);

  // The type.
  const keep = new Set();
  const show = (nodes, l, d, opts) => {
    for (const n of nodes) {
      keep.add(n);
      if (!n.isConnected) overlay.appendChild(n);
      animateIn(n, l, d, opts);
    }
  };
  show(overlayFor(shot, i), local, shot.dur, shot.kind === "chapter" ? { delay: 0.15 } : {});
  // A chapter card wipes away over the start of the next shot.
  const prev = shots[i - 1];
  if (prev?.kind === "chapter" && local < 0.7) {
    const nodes = overlayFor(prev, i - 1);
    for (const n of nodes) {
      keep.add(n);
      if (!n.isConnected) overlay.appendChild(n);
      n.style.clipPath = `inset(0 0 0 ${(ease(local / 0.7) * 100).toFixed(2)}%)`;
      [...n.children].forEach((c) => (c.style.opacity = "1"));
    }
  }
  if (shot.kind === "chapter") {
    for (const n of overlayFor(shot, i)) {
      n.style.clipPath = `inset(0 ${((1 - ease(clamp(local / 0.6))) * 100).toFixed(2)}% 0 0)`;
      // The card holds to the end; the next shot wipes it away.
      [...n.children].forEach((c, j) => {
        const a = ease(clamp((local - 0.3 - j * 0.12) / 0.7));
        c.style.opacity = a.toFixed(3);
        c.style.transform = `translateY(${((1 - a) * 26).toFixed(1)}px)`;
      });
    }
  }
  for (const n of [...overlay.children]) if (!keep.has(n)) n.remove();
  await document.fonts.ready;
}

window.film = { frame, total, fps: FPS, timeline, chapterTimes: chapterTimes?.(shots) };
window.filmReady = true;
