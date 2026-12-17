// Renders the demo film (docs/plans/demo-video.md): serves the repository to headless Chromium,
// opens the frames page (demo/stage/), draws every frame, and pipes them to ffmpeg. WebGL runs
// on SwiftShader, so no GPU is needed.
//
//   node demo/render.ts                         # the film → out/sundeck-pro-demo-voiceover.mp4
//   node demo/render.ts --version music         # without the voice → out/sundeck-pro-demo-music.mp4
//                                               #   (with build/demo/music.wav)
//   node demo/render.ts --stills 3,12.5,40      # single frames → build/demo/stills-out/*.png
//   node demo/render.ts --from 30 --to 60       # a stretch (no sound)
//   node demo/render.ts --timeline              # only build/demo/timeline.json, for demo/score.py
//   options: --workers 3 (parallel pages), --audio build/demo/mix.wav
//
// Run demo/prepare.ts first.

import { spawn } from "node:child_process";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium, type Page } from "playwright-core";
import { chromePath } from "../src/chrome.ts";

const root = join(import.meta.dirname, "..");
const repo = join(root, "..", "..");
const args = process.argv.slice(2);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const VERSION = opt("--version") === "music" ? "music" : "voice";
const FPS = 60;

const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
};
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]!));
  const file = join(repo, path);
  if (!file.startsWith(repo) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;

const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

async function openPage(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on("pageerror", (e) => console.error("page:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
  await page.goto(`http://127.0.0.1:${port}/apps/video/demo/stage/index.html?v=${VERSION}`);
  await page.waitForFunction(() => (window as unknown as { filmReady?: boolean }).filmReady, null, {
    timeout: 60000,
  });
  return page;
}

const draw = (page: Page, t: number) =>
  page.evaluate(
    (s) => (window as unknown as { film: { frame: (t: number) => Promise<void> } }).film.frame(s),
    t,
  );

const first = await openPage();
const total = await first.evaluate(
  () => (window as unknown as { film: { total: number } }).film.total,
);
console.log(`Film: ${total.toFixed(1)} s`);
// The timing the score is built on.
writeFileSync(
  join(root, "build", "demo", "timeline.json"),
  JSON.stringify(
    await first.evaluate(() =>
      (window as unknown as { film: { timeline: () => unknown } }).film.timeline(),
    ),
    null,
    1,
  ),
);
if (args.includes("--timeline")) {
  await browser.close();
  server.close();
  process.exit(0);
}

if (opt("--stills")) {
  const dir = join(root, "build", "demo", "stills-out");
  mkdirSync(dir, { recursive: true });
  for (const s of opt("--stills")!.split(",").map(Number)) {
    await draw(first, s);
    await first.screenshot({ path: join(dir, `${s.toFixed(2)}.png`) });
    console.log(join(dir, `${s.toFixed(2)}.png`));
  }
} else {
  const from = Number(opt("--from") ?? 0);
  const to = Math.min(total, Number(opt("--to") ?? total));
  const count = Math.round((to - from) * FPS);
  const workers = Number(opt("--workers") ?? 2);
  const pages = [first, ...(await Promise.all(Array.from({ length: workers - 1 }, openPage)))];
  const outDir = join(root, "out");
  mkdirSync(outDir, { recursive: true });
  const whole = from === 0 && to === total;
  const silent = join(root, "build", "demo", `video-${VERSION}.mp4`);
  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      String(FPS),
      "-i",
      "-",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      silent,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  // Workers draw frames ahead in order; frames are written in order.
  const done = new Map<number, Buffer>();
  let next = 0;
  let written = 0;
  const started = Date.now();
  const flush = async () => {
    while (done.has(written)) {
      const buf = done.get(written)!;
      done.delete(written);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      written++;
      if (written % 90 === 0) {
        const rate = written / ((Date.now() - started) / 1000);
        console.log(
          `${written}/${count} frames, ${rate.toFixed(2)}/s, ${((count - written) / rate / 60).toFixed(1)} min left`,
        );
      }
    }
  };
  await Promise.all(
    pages.map(async (page) => {
      for (;;) {
        // Keep workers from running too far ahead of the writer.
        while (next - written > 60) await new Promise((r) => setTimeout(r, 20));
        const i = next++;
        if (i >= count) return;
        await draw(page, from + i / FPS);
        done.set(i, await page.screenshot({ type: "jpeg", quality: 95 }));
        await flush();
      }
    }),
  );
  await flush();
  ff.stdin.end();
  await new Promise((r) => ff.on("exit", r));
  const audio =
    opt("--audio") ?? join(root, "build", "demo", VERSION === "music" ? "music.wav" : "mix.wav");
  const name = VERSION === "music" ? "sundeck-pro-demo-music" : "sundeck-pro-demo-voiceover";
  const out = join(outDir, whole ? `${name}.mp4` : `${name}-${from}-${to}.mp4`);
  if (whole && existsSync(audio)) {
    await new Promise((r, j) =>
      spawn(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-i",
          silent,
          "-i",
          audio,
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "256k",
          "-shortest",
          out,
        ],
        {
          stdio: "inherit",
        },
      ).on("exit", (c) => (c === 0 ? r(0) : j(new Error(`ffmpeg ${c}`)))),
    );
  } else {
    writeFileSync(out, readFileSync(silent));
    rmSync(silent);
  }
  console.log(out);
}
await browser.close();
server.close();
