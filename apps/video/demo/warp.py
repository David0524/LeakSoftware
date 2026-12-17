"""Plays an iPhone recording's slowed animations back at normal speed (demo/prepare.ts).

DemoVideoTests runs the app with its animations five times slower (DEMO_ANIMATION_SPEED 0.2),
because the CI simulator draws only a few pictures per animation at full speed. This gives each
of the recording's pictures a new time: where the screen moves (a run of pictures that differ,
close together), the run lasts a fifth as long, its pictures evenly spaced (the simulator hands
them over in bursts); a still screen and the pause before a move keep their length. Typing and
other small changes aren't moves, so they keep their pace.

    python3 demo/warp.py iphone 5      # after demo/prepare.ts; writes build/demo/iphone/warp.json

warp.json: {"k": 5, "times": [new time of picture 0, 1, ...]}, in seconds of the film's clip;
prepare.ts then builds the 60 fps frames from these times, and `film_time()` maps a moment of
the recording (a step or a tap) to the clip.
"""

import json
import os
import subprocess
import sys

from PIL import Image, ImageChops

ROOT = os.path.join(os.path.dirname(__file__), "..", "build", "demo")
GAP = 0.6  # pictures further apart than this aren't one move
MOVED = 0.02  # a move changes at least this share of the screen


def pts_of(mov):
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "packet=pts_time",
         "-of", "csv=p=0", mov], text=True)
    return sorted(float(x) for x in out.split())


def thumb(path):
    im = Image.open(path)
    im.draft("L", (im.width // 8, im.height // 8))
    return im.convert("L").resize((150, 326))


def moved(a, b):
    hist = ImageChops.difference(a, b).histogram()
    return sum(hist[20:]) / (150 * 326) >= MOVED


def warp(pts, changed, k):
    """New times: runs of close, changed pictures shrink k times, evenly spaced."""
    n = len(pts)
    times = [0.0] * n
    times[0] = pts[0]
    i = 1
    while i < n:
        if changed[i] and pts[i] - pts[i - 1] < GAP and i + 1 < n:
            # A move from picture i - 1 on: as long as the next picture changed and is close.
            a = i - 1
            b = i
            while b + 1 < n and changed[b + 1] and pts[b + 1] - pts[b] < GAP:
                b += 1
            span = (pts[b] - pts[a]) / k
            for j in range(a + 1, b + 1):
                times[j] = times[a] + span * (j - a) / (b - a)
            i = b + 1
        else:
            times[i] = times[i - 1] + (pts[i] - pts[i - 1])
            i += 1
    return times


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "iphone"
    k = float(sys.argv[2]) if len(sys.argv) > 2 else 5.0
    frames = os.path.join(ROOT, "frames", name)
    pts = pts_of(os.path.join(ROOT, name, "iphone.mov"))
    pictures = sorted(f for f in os.listdir(frames) if f.startswith("u"))
    if len(pictures) != len(pts):
        sys.exit(f"{name}: {len(pictures)} pictures for {len(pts)} times; run prepare.ts first")
    changed = [False]
    prev = thumb(os.path.join(frames, pictures[0]))
    for f in pictures[1:]:
        cur = thumb(os.path.join(frames, f))
        changed.append(moved(prev, cur))
        prev = cur
    times = warp(pts, changed, k)
    json.dump({"k": k, "pts": pts, "times": times}, open(os.path.join(ROOT, name, "warp.json"), "w"))
    print(f"{name}: {pts[-1]:.1f} s recorded, {times[-1]:.1f} s played back")


def film_time(warp_data, t):
    """A moment of the recording (seconds of its pts) in the clip, between pictures linearly."""
    pts, times = warp_data["pts"], warp_data["times"]
    lo, hi = 0, len(pts) - 1
    if t <= pts[0]:
        return times[0] + (t - pts[0])
    if t >= pts[hi]:
        return times[hi] + (t - pts[hi])
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if pts[mid] <= t:
            lo = mid
        else:
            hi = mid
    f = (t - pts[lo]) / ((pts[hi] - pts[lo]) or 1)
    return times[lo] + f * (times[hi] - times[lo])


if __name__ == "__main__":
    main()
