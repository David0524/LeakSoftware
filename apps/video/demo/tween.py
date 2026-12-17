"""Fill in the phone recording's slow moves with in-between pictures.

Finger scrolls aren't animations, so slowing the app's animations for the recording (warp.py)
doesn't help them: the simulator draws them at about 20 pictures a second, and they step. For
every film frame that falls between two different pictures less than MAX apart, this writes a
picture in between them, moved along the optical flow, and links the frame to it.

Run by demo/prepare.ts after it links the frames: python3 demo/tween.py <frames dir> <warp.json>
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np

MAX = 0.15  # longer gaps are holds, not motion
SCALE = 0.5  # flow is worked out at half size


def flow(a, b, dis):
    small = lambda im: cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), None, fx=SCALE, fy=SCALE)
    f = dis.calc(small(a), small(b), None)
    return cv2.resize(f, (a.shape[1], a.shape[0])) / SCALE


def between(job):
    d, j, frames = job  # pictures j and j+1, and (film frame, fraction) pairs between them
    a = cv2.imread(os.path.join(d, f"u{j:06d}.jpg"))
    b = cv2.imread(os.path.join(d, f"u{j + 1:06d}.jpg"))
    if np.abs(a.astype(np.int16) - b.astype(np.int16)).mean() < 0.5:
        return []
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    fab, fba = flow(a, b, dis), flow(b, a, dis)
    h, w = a.shape[:2]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    out = []
    for k, t in frames:
        wa = cv2.remap(a, gx - t * fab[..., 0], gy - t * fab[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        wb = cv2.remap(b, gx - (1 - t) * fba[..., 0], gy - (1 - t) * fba[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        name = f"t{k:06d}.jpg"
        cv2.imwrite(os.path.join(d, name), cv2.addWeighted(wa, 1 - t, wb, t, 0), [cv2.IMWRITE_JPEG_QUALITY, 95])
        out.append((k, name))
    return out


def main():
    d, warp_file = sys.argv[1], sys.argv[2]
    times = json.load(open(warp_file))["times"]
    for f in os.listdir(d):
        if f.startswith("t"):
            os.remove(os.path.join(d, f))
    jobs, j = {}, 0
    for k in range(int(times[-1] * 60) + 1):
        while j + 1 < len(times) and times[j + 1] <= k / 60 + 1e-6:
            j += 1
        if j + 1 >= len(times):
            break
        t0, t1 = times[j], times[j + 1]
        frac = (k / 60 - t0) / (t1 - t0) if t1 > t0 else 0
        if 1.5 / 60 < t1 - t0 < MAX and frac > 0.05:
            jobs.setdefault(j, []).append((k, frac))
    done = 0
    with ProcessPoolExecutor() as pool:
        for out in pool.map(between, [(d, j, fr) for j, fr in jobs.items()], chunksize=8):
            for k, name in out:
                link = os.path.join(d, f"{k + 1:06d}.jpg")
                os.remove(link)
                os.link(os.path.join(d, name), link)
                done += 1
    print(f"{os.path.basename(d)}: {done} in-between pictures for {len(jobs)} gaps")


if __name__ == "__main__":
    main()
