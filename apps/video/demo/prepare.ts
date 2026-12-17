// Readies the demo film's recordings for the frames page (demo/stage/film.js): each clip's
// frames as JPEGs at 30 fps in build/demo/frames/<clip>/, and build/demo/clips.json (how many
// frames each clip has, where the website's mouse went, and the tall customer-page pictures).
//
//   node demo/prepare.ts
//
// Clips: build/demo/web/*.mp4 (demo/capture-web.ts) with their .json, build/demo/web/*.png
// (customer pages, shown scrolled), and build/demo/iphone/iphone.mp4 (the demo-video-iphone
// workflow's artifact, downloaded with `gh run download <id> -n demo-video-iphone -D
// build/demo/iphone`).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const root = join(import.meta.dirname, "..");
const build = join(root, "build", "demo");
const frames = join(build, "frames");
mkdirSync(frames, { recursive: true });

interface Clip {
  frames: number;
  pointer?: unknown[];
  marks?: unknown[];
  still?: string;
  width?: number;
  height?: number;
}
const clips: Record<string, Clip> = {};

function extract(name: string, file: string, scale?: string) {
  const dir = join(frames, name);
  const done = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jpg")).length : 0;
  if (!done) {
    mkdirSync(dir, { recursive: true });
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      file,
      "-vf",
      `fps=30${scale ? `,scale=${scale}` : ""}`,
      "-q:v",
      "2",
      join(dir, "%06d.jpg"),
    ]);
  }
  return readdirSync(dir).filter((f) => f.endsWith(".jpg")).length;
}

const web = join(build, "web");
for (const f of existsSync(web) ? readdirSync(web) : []) {
  const name = basename(f).replace(/\.(mp4|png)$/, "");
  if (f.endsWith(".mp4")) {
    const meta = existsSync(join(web, `${name}.json`))
      ? JSON.parse(readFileSync(join(web, `${name}.json`), "utf8"))
      : {};
    clips[name] = {
      frames: extract(name, join(web, f), "2880:1800"),
      pointer: meta.pointer,
      marks: meta.marks,
    };
  } else if (f.endsWith(".png") && !f.endsWith("-failed.png")) {
    clips[name] = { frames: 1, still: `web/${f}` };
  }
}
const iphone = join(build, "iphone", "iphone.mp4");
if (existsSync(iphone)) clips.iphone = { frames: extract("iphone", iphone, "1206:2622") };
for (const f of existsSync(join(build, "stills")) ? readdirSync(join(build, "stills")) : []) {
  clips[basename(f).replace(/\.\w+$/, "")] = { frames: 1, still: `stills/${f}` };
}

writeFileSync(join(build, "clips.json"), JSON.stringify(clips));
for (const [k, v] of Object.entries(clips))
  console.log(k.padEnd(22), v.still ?? `${v.frames} frames`);
