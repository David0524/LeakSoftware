// Readies the demo film's recordings for the frames page (demo/stage/film.js): each clip's
// frames as JPEGs at 60 fps in build/demo/frames/<clip>/, and build/demo/clips.json (how many
// frames each clip has, where the website's mouse went, and the tall customer-page pictures).
//
//   node demo/prepare.ts
//
// Clips: build/demo/web/*.mp4 (demo/capture-web.ts) with their .json, build/demo/web/*.png
// (customer pages, shown scrolled), and build/demo/iphone/iphone.mov (the demo-video-iphone
// workflow's artifact, downloaded with `gh run download <id> -n demo-video-iphone -D
// build/demo/iphone`).

import { execFileSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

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
  // Made again when the recording, the frame rate or the size changed.
  const stamp = `${file} ${statSync(file).mtimeMs} 60 ${scale ?? ""}`;
  const stampFile = join(dir, "source.txt");
  if (!existsSync(stampFile) || readFileSync(stampFile, "utf8") !== stamp) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-threads",
      "4",
      "-i",
      file,
      "-vf",
      `fps=60${scale ? `,scale=${scale}` : ""}`,
      "-q:v",
      "2",
      join(dir, "%06d.jpg"),
    ]);
    writeFileSync(stampFile, stamp);
  }
  return readdirSync(dir).filter((f) => /^\d{6}\.jpg$/.test(f)).length;
}

/**
 * The simulator's own recording (iphone.mov), at 60 fps. Its encoder reorders frames far deeper
 * than the stream declares (a frame shown at 44 s is stored before one shown at 17 s), so ffmpeg
 * pairs frames with the wrong times and drops the "late" ones: every animation became one jump
 * (runs 7 to 13). The decoder still puts out the pictures in the right order, so each takes the
 * next of the sorted timestamps; each 60 fps frame is then a hard link to the picture on screen.
 */
function extractMov(name: string, file: string, scale: string) {
  const dir = join(frames, name);
  const stamp = `${file} ${statSync(file).mtimeMs} 60 ${scale} sorted`;
  const stampFile = join(dir, "source.txt");
  if (!existsSync(stampFile) || readFileSync(stampFile, "utf8") !== stamp) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-threads",
      "4",
      "-i",
      file,
      "-fps_mode",
      "passthrough",
      "-vf",
      // Numbered in the decoder's order (the encoder refuses times that go backwards); the
      // real times come from the sorted list below.
      `setpts=N/(60*TB),scale=${scale}`,
      "-enc_time_base",
      "1/60",
      "-q:v",
      "2",
      "-start_number",
      "0",
      join(dir, "u%06d.jpg"),
    ]);
    writeFileSync(stampFile, stamp);
  }
  // The pictures' times: the recording's own (sorted), or warp.json's when the run recorded its
  // animations slowed (demo/warp.py plays them back at normal speed).
  const warpFile = join(dirname(file), "warp.json");
  const warped = existsSync(warpFile);
  const linkStamp = `${stamp} ${warped ? statSync(warpFile).mtimeMs : "unwarped"}`;
  const linkStampFile = join(dir, "links.txt");
  if (!existsSync(linkStampFile) || readFileSync(linkStampFile, "utf8") !== linkStamp) {
    const pts: number[] = warped
      ? JSON.parse(readFileSync(warpFile, "utf8")).times
      : execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-select_streams",
            "v",
            "-show_entries",
            "packet=pts_time",
            "-of",
            "csv=p=0",
            file,
          ],
          { encoding: "utf8", maxBuffer: 1 << 26 },
        )
          .split("\n")
          .filter(Boolean)
          .map(Number)
          .sort((a, b) => a - b);
    const pictures = readdirSync(dir).filter((f) => f.startsWith("u")).length;
    if (pictures !== pts.length)
      throw new Error(`${name}: ${pictures} pictures for ${pts.length} times`);
    for (const f of readdirSync(dir)) if (/^\d{6}\.jpg$/.test(f)) rmSync(join(dir, f));
    let j = 0;
    const last = Math.floor(pts.at(-1)! * 60);
    for (let k = 0; k <= last; k++) {
      while (j + 1 < pts.length && pts[j + 1]! <= k / 60 + 1e-6) j++;
      linkSync(
        join(dir, `u${String(j).padStart(6, "0")}.jpg`),
        join(dir, `${String(k + 1).padStart(6, "0")}.jpg`),
      );
    }
    // Finger scrolls weren't slowed with the animations: fill in their steps (demo/tween.py).
    if (warped)
      execFileSync("python3", [join(import.meta.dirname, "tween.py"), dir, warpFile], {
        stdio: "inherit",
      });
    writeFileSync(linkStampFile, linkStamp);
  }
  return readdirSync(dir).filter((f) => /^\d{6}\.jpg$/.test(f)).length;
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
// build/demo/iphone holds the main walk-through; build/demo/iphone-billing, when present, a
// second run whose quote and payment steps the film cuts in.
for (const name of ["iphone", "iphone-billing"]) {
  const mov = join(build, name, "iphone.mov");
  const mp4 = join(build, name, "iphone.mp4");
  if (existsSync(mov)) clips[name] = { frames: extractMov(name, mov, "1206:2622") };
  else if (existsSync(mp4)) clips[name] = { frames: extract(name, mp4, "1206:2622") };
}
// The closing shot: the 3D mark's 1080p clip from the logo-3d workflow, its last 8.5 seconds made
// 60 fps with ffmpeg's minterpolate (docs/plans/demo-video.md).
const logo = join(build, "logo3d", "logo60.mp4");
if (existsSync(logo)) clips.logo = { frames: extract("logo", logo) };
for (const f of existsSync(join(build, "stills")) ? readdirSync(join(build, "stills")) : []) {
  clips[basename(f).replace(/\.\w+$/, "")] = { frames: 1, still: `stills/${f}` };
}

writeFileSync(join(build, "clips.json"), JSON.stringify(clips));
for (const [k, v] of Object.entries(clips))
  console.log(k.padEnd(22), v.still ?? `${v.frames} frames`);
