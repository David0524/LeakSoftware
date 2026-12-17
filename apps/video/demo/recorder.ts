// Real screen recordings of the website for the demo film (docs/plans/demo-video.md). Chromium's
// own screencast (CDP Page.startScreencast) sends a frame each time the page paints, with its
// time; `Recording.save` turns that into a steady 60 fps clip (holding each frame until the next
// paint) and encodes it with ffmpeg. The screencast is drawn at CSS pixels whatever the device
// scale, so capture-web.ts films a 1920 × 1200 window with the page zoomed 4/3 (the same layout
// as 1440 × 900). Under recording the browser paints only a few frames a second, so a clip can be
// filmed in slow motion (`slow`): the page's animations, the mouse and every pause run that many
// times slower, and `save` plays it back at normal speed with that many times the frames. Headless Chromium draws no mouse pointer: `glide` and
// `press` note where the mouse went, and the film draws the pointer and click rings from that.

import { spawn } from "node:child_process";
import { linkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CDPSession, Page } from "playwright-core";

export const FPS = 60;

interface Frame {
  t: number;
  data: Buffer;
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

let slow = 1;
/** Waits `ms` of the film's time (longer while filming in slow motion). */
export const hold = (page: Page, ms: number) => page.waitForTimeout(ms * slow);

const mouse = new WeakMap<Page, { x: number; y: number }>();

/** Where the mouse was and when (ms since epoch), for the film to draw the pointer smoothly. */
export interface PointerSample {
  t: number;
  x: number;
  y: number;
  down?: boolean;
}
const tracks = new WeakMap<Page, PointerSample[]>();
export const pointerTrack = (page: Page) => {
  if (!tracks.has(page)) tracks.set(page, []);
  return tracks.get(page)!;
};

/**
 * Moves the mouse to (x, y) over `ms` of real time, eased, on a slight arc. The browser may be
 * slow while it records, so the steps follow the clock: each lands where the curve is at that
 * moment, and the film draws the pointer from the curve itself (`pointerTrack`), not the steps.
 */
export async function glide(page: Page, x: number, y: number, ms = 700) {
  ms *= slow;
  const from = mouse.get(page) ?? { x: x - 300, y: y + 200 };
  const bend = Math.min(90, Math.hypot(x - from.x, y - from.y) * 0.08);
  const track = pointerTrack(page);
  const t0 = Date.now();
  const at = (k: number) => {
    const e = ease(Math.min(1, k));
    return {
      x: from.x + (x - from.x) * e,
      y: from.y + (y - from.y) * e - Math.sin(Math.PI * e) * bend,
    };
  };
  // The curve, sampled finely for the film.
  for (let i = 0; i <= 60; i++) track.push({ t: t0 + (ms * i) / 60, ...at(i / 60) });
  let steps = 0;
  let moving = 0;
  for (;;) {
    const k = (Date.now() - t0) / Math.max(1, ms);
    const p = at(k);
    const m0 = Date.now();
    await page.mouse.move(p.x, p.y);
    moving += Date.now() - m0;
    steps++;
    if (k >= 1) break;
    await page.waitForTimeout(40);
  }
  if (process.env.DEMO_DEBUG && ms > 300)
    console.log(
      `glide ${Math.round(ms)} ms: ${steps} steps, moves ${Math.round(moving / steps)} ms each`,
    );
  mouse.set(page, { x, y });
}

/** Presses and lets go where the mouse is, noted for the film's click ring. */
export async function press(page: Page) {
  const p = mouse.get(page) ?? { x: 0, y: 0 };
  pointerTrack(page).push({ t: Date.now(), ...p, down: true });
  await page.mouse.down();
  await page.waitForTimeout(90 * slow);
  await page.mouse.up();
}

/** Glides to the middle of `locator` and clicks it, with a short human pause. */
export async function clickOn(
  page: Page,
  locator: ReturnType<Page["locator"]>,
  { ms = 800, pause = 250 }: { ms?: number; pause?: number } = {},
) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const b = await locator.boundingBox();
  if (!b) throw new Error(`Nothing to click: ${locator}`);
  await glide(page, b.x + b.width / 2, b.y + b.height / 2, ms);
  await hold(page, pause);
  await press(page);
}

/** Scrolls the page smoothly by `dy` CSS pixels over `ms`. */
export async function smoothScroll(page: Page, dy: number, ms = 1200, selector?: string) {
  ms *= slow;
  const steps = Math.max(2, Math.round((ms / 1000) * 60));
  let done = 0;
  for (let i = 1; i <= steps; i++) {
    const target = Math.round(dy * ease(i / steps));
    const step = target - done;
    done = target;
    await page.evaluate(
      ([s, sel]) => {
        const el = sel ? document.querySelector(sel as string) : null;
        if (el) el.scrollBy(0, s as number);
        else window.scrollBy(0, s as number);
      },
      [step, selector ?? null],
    );
    await page.waitForTimeout(1000 / 60);
  }
}

export class Recording {
  private frames: Frame[] = [];
  private cdp!: CDPSession;
  private started = 0;
  private marks: { name: string; t: number }[] = [];
  private page: Page;
  private slow = 1;
  private pointerScale = 1;
  readonly name: string;
  private constructor(page: Page, name: string) {
    this.page = page;
    this.name = name;
  }

  static async start(
    page: Page,
    name: string,
    size: { width: number; height: number },
    opts: { slow?: number; pointerScale?: number } = {},
  ) {
    const r = new Recording(page, name);
    r.slow = slow = opts.slow ?? 1;
    r.pointerScale = opts.pointerScale ?? 1;
    r.cdp = await page.context().newCDPSession(page);
    if (r.slow !== 1) {
      await r.cdp.send("Animation.enable");
      await r.cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / r.slow });
      // The page's timers too (a toast's few seconds, a debounce), or they end that many times
      // too soon in the film.
      await page.evaluate((k) => {
        const w = window as unknown as Record<string, unknown> & typeof window;
        if (w.__demoSlow) return;
        w.__demoSlow = k;
        const timeout = window.setTimeout.bind(window);
        const interval = window.setInterval.bind(window);
        window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
          timeout(fn, (ms ?? 0) * k, ...args)) as typeof window.setTimeout;
        window.setInterval = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
          interval(fn, (ms ?? 0) * k, ...args)) as typeof window.setInterval;
      }, r.slow);
    }
    r.cdp.on("Page.screencastFrame", (f) => {
      r.frames.push({
        t: f.metadata.timestamp ?? Date.now() / 1000,
        data: Buffer.from(f.data, "base64"),
      });
      r.cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await r.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 95,
      maxWidth: size.width,
      maxHeight: size.height,
      everyNthFrame: 1,
    });
    // A paint to begin on.
    await page.evaluate(() =>
      document.body.style.setProperty("--demo-nudge", String(Math.random())),
    );
    await page.waitForTimeout(300);
    r.started = Date.now() / 1000;
    return r;
  }

  /** Names this moment of the clip (seconds from its start), for the film's timing. */
  mark(name: string) {
    this.marks.push({ name, t: (Date.now() / 1000 - this.started) / this.slow });
  }

  async save(dir: string) {
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    const end = Date.now() / 1000;
    const frames = this.frames.filter((f) => f.t >= this.started - 1).sort((a, b) => a.t - b.t);
    if (!frames.length) throw new Error(`${this.name}: no frames`);
    if (process.env.DEMO_DEBUG)
      for (let m = 0; m + 1 < this.marks.length; m++) {
        const a = this.started + this.marks[m]!.t * this.slow;
        const b = this.started + this.marks[m + 1]!.t * this.slow;
        const n = frames.filter((f) => f.t >= a && f.t < b).length;
        console.log(
          `${this.marks[m]!.name}: ${(n / ((b - a) / this.slow)).toFixed(1)} paints a film second`,
        );
      }
    const gaps = frames.slice(1).map((f, i) => f.t - frames[i]!.t);
    console.log(
      `${this.name}: ${frames.length} paints in ${(end - this.started).toFixed(1)} s, ` +
        `${((frames.length / (end - this.started)) * this.slow).toFixed(1)} a film second ` +
        `(median gap ${(gaps.sort((a, b) => a - b)[gaps.length >> 1]! * 1000).toFixed(0)} ms)`,
    );
    const tmp = join(dir, `.${this.name}-frames`);
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    // Film time runs `slow` times faster than the clock did.
    const count = Math.ceil(((end - this.started) / this.slow) * FPS);
    let j = 0;
    const list: string[] = [];
    for (let i = 0; i < count; i++) {
      const t = this.started + (i / FPS) * this.slow;
      while (j + 1 < frames.length && frames[j + 1]!.t <= t) j++;
      const file = join(tmp, `${String(j).padStart(6, "0")}.jpg`);
      list.push(file);
    }
    // One numbered picture per film frame (a held frame is the same file, linked), read at 60
    // fps. The concat demuxer used before put each picture on a 1/25 s grid, so every clip
    // played at about 25 fps whatever the page drew.
    const written = new Set<string>();
    list.forEach((file, i) => {
      if (!written.has(file)) {
        writeFileSync(file, frames[Number(file.slice(-10, -4))]!.data);
        written.add(file);
      }
      linkSync(file, join(tmp, `f${String(i).padStart(6, "0")}.jpg`));
    });
    const out = join(dir, `${this.name}.mp4`);
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-framerate",
      String(FPS),
      "-i",
      join(tmp, "f%06d.jpg"),
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "14",
      "-pix_fmt",
      "yuv420p",
      out,
    ]);
    const k = this.pointerScale;
    const pointer = pointerTrack(this.page).map((p) => ({
      ...p,
      x: p.x * k,
      y: p.y * k,
      t: (p.t / 1000 - this.started) / this.slow,
    }));
    writeFileSync(
      join(dir, `${this.name}.json`),
      JSON.stringify(
        { marks: this.marks, seconds: (end - this.started) / this.slow, pointer },
        null,
        1,
      ),
    );
    slow = 1;
    rmSync(tmp, { recursive: true, force: true });
    return out;
  }
}

function run(cmd: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: "inherit" });
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
