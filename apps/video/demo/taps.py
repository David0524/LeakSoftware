"""Times the touch ripples of the iPhone recording (demo/stage/film.js).

The test prints each tap (DEMO-TAP <unix seconds> <x> <y>, points) just before XCUITest taps,
but XCUITest first waits for the app to settle, up to several seconds (run 10: 9 s). So each
tap is put where the picture first changes near its point after it was printed: the button
lighting up, or the screen answering.

    python3 demo/taps.py        # after demo/prepare.ts; writes build/demo/iphone/taps.json
    python3 demo/taps.py iphone-billing   # the second run, if there is one
"""

import json
import os
import sys

from PIL import Image, ImageChops

from warp import film_time

ROOT = os.path.join(os.path.dirname(__file__), "..", "build", "demo")
NAME = sys.argv[1] if len(sys.argv) > 1 else "iphone"
IPHONE = os.path.join(ROOT, NAME)
FRAMES = os.path.join(ROOT, "frames", NAME)
FPS = 60
SCALE = 6  # frames are 1206 x 2622 (3x points); compared at a sixth
SEARCH = 12.0  # seconds after the print to look for the tap


def frame(n, cache={}):
    if n not in cache:
        if len(cache) > 400:
            cache.clear()
        path = os.path.join(FRAMES, f"{n:06d}.jpg")
        im = Image.open(path).convert("L")
        cache[n] = im.resize((im.width // SCALE, im.height // SCALE))
    return cache[n]


def changed(a, b, box):
    region = ImageChops.difference(frame(a).crop(box), frame(b).crop(box))
    hist = region.histogram()
    # The share of pixels that moved noticeably.
    moved = sum(hist[24:])
    return moved / max(1, region.width * region.height)


def main():
    start = float(open(os.path.join(IPHONE, "recording-start.txt")).read())
    # A run recorded with its animations slowed: the frames follow warp.json's times.
    warp_file = os.path.join(IPHONE, "warp.json")
    warp = json.load(open(warp_file)) if os.path.exists(warp_file) else None
    total = len([f for f in os.listdir(FRAMES) if f[:6].isdigit()])
    out = []
    for line in open(os.path.join(IPHONE, "taps.txt")):
        parts = line.split()
        if len(parts) < 4:
            continue
        printed, x, y = float(parts[1]) - start, int(parts[2]), int(parts[3])
        if warp:
            printed = film_time(warp, printed)
        px, py = x * 3 // SCALE, y * 3 // SCALE
        r = 120 // SCALE
        box = (max(0, px - r), max(0, py - r), px + r, py + r)
        first = int(printed * FPS) + 1
        found = None
        for n in range(max(2, first), min(total, first + int(SEARCH * FPS))):
            if changed(n - 1, n, box) > 0.04:
                found = n
                break
        if found is None:
            continue
        # The finger lands a moment before the button answers.
        out.append({"t": round((found - 1) / FPS - 0.05, 3), "x": x * 3, "y": y * 3})
    json.dump(out, open(os.path.join(IPHONE, "taps.json"), "w"))
    print(f"{len(out)} taps timed")


if __name__ == "__main__":
    main()
