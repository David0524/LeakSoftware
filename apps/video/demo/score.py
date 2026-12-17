"""The demo film's soundtrack and mix (docs/plans/demo-video.md), made in code from nothing.

A laid-back tropical house groove, the bed SaaS demos use (mid-tempo, instrumental, steady, no
drops) with a beach feel for a pool company: 108 BPM in D major (D, A, Bm, G, a bar each).
  - a strummed acoustic guitar (Karplus-Strong strings) on a syncopated island rhythm,
  - a warm, low pad, and a round bass on the same rhythm,
  - a soft four-on-the-floor kick, a light clap on 2 and 4, a swung shaker, a few congas,
  - pad and guitar pump gently with the kick, the way house records do.
No chimes, swells, risers or hits (owner, 2026-12-17: "you tend to include a lot of like chimes
and weird things"). The title plays guitar and pad only; the groove comes in with the first shot;
on the end card the drums drop out and the last chord rings.
Under each narration line the music steps back about 9.5 dB and comes back up between lines.

    python3 demo/score.py        # reads build/demo/timeline.json, writes build/demo/mix.wav
                                 # (voice and music) and build/demo/music.wav (music alone)
    python3 demo/score.py --music-only 30   # 30 s of the bed alone, build/demo/music-preview.wav

timeline.json (demo/render.ts --timeline): {"total": s, "title_end": s, "end_start": s,
"lines": [{"start": s, "file": "build/demo/voice/<line>.wav"}, ...]}.
"""

import json
import os
import sys
import wave

import numpy as np

SR = 48000
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BUILD = os.path.join(ROOT, "build", "demo")
BPM = 108.0
BEAT = 60.0 / BPM
STEP = BEAT / 4  # a sixteenth
BAR = BEAT * 4
SWING = 0.12  # how late the off sixteenths fall, as a share of a sixteenth

rng = np.random.default_rng(11)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# Open-position guitar voicings, low string first (MIDI), and the bass root.
CHORDS = [
    {"guitar": [50, 57, 62, 66], "root": 38},  # D: D3 A3 D4 F#4
    {"guitar": [45, 52, 57, 61, 64], "root": 33},  # A: A2 E3 A3 C#4 E4
    {"guitar": [47, 54, 59, 62, 66], "root": 35},  # Bm: B2 F#3 B3 D4 F#4
    {"guitar": [43, 47, 50, 55, 59, 67], "root": 31},  # G: G2 B2 D3 G3 B3 G4
]
PAD = [[57, 62, 66], [57, 61, 64], [54, 59, 62], [55, 59, 62]]

# The island strum, in sixteenths: hits on 1, the "a" of 1, the "&" of 2 (3-3-2), then 3's "&"
# and 4. Down strums low to high, up strums high to low and lighter.
STRUM = [(0, "d", 1.0), (3, "u", 0.6), (6, "d", 0.85), (10, "u", 0.65), (12, "d", 0.8), (14, "u", 0.5)]
BASS = [(0, 0, 1.0), (6, 0, 0.8), (10, 0, 0.85), (14, 7, 0.6)]  # (step, interval, level)
CONGA = [(7, "lo"), (11, "hi"), (15, "hi")]


def step_time(bar_start, s):
    t = bar_start + s * STEP
    return t + (SWING * STEP if s % 2 else 0)


def lowpass(x, cutoff, order=2):
    """A gentle low-pass in the frequency domain (no scipy)."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    h = 1 / np.sqrt(1 + (f / cutoff) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def highpass(x, cutoff, order=2):
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = 1e-9
    h = 1 / np.sqrt(1 + (cutoff / f) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def eq(x, curve):
    """A smooth EQ: gains in dB at frequencies, interpolated on a log scale."""
    n = len(x)
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 10)
    fs, gs = zip(*sorted(curve.items()))
    g = np.interp(np.log(f), np.log(fs), gs)
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (g / 20), n)


def string(freq, dur, bright=0.5, damp=0.996):
    """A plucked steel string: Karplus-Strong, made a little sharp and resampled to pitch."""
    n = int(dur * SR)
    length = int(SR / freq)  # the loop's delay; with the averaging filter it sounds at SR/(L+0.5)
    true = SR / (length + 0.5)
    m = int(n * true / freq) + 2  # samples to make before resampling down to `freq`
    burst = rng.uniform(-1, 1, length)
    # Soften the pick: average neighbours (less bright = rounder, nylon-like).
    for _ in range(int(6 + (1 - bright) * 8)):
        burst = 0.5 * (burst + np.roll(burst, 1))
    burst -= burst.mean()
    y = np.zeros(m + length + 1)
    y[1 : length + 1] = burst
    # y[i] = damp * (y[i-L] + y[i-L-1]) / 2, a period at a time (each block reads the last).
    i = length + 1
    while i < len(y):
        k = min(length, len(y) - i)
        y[i : i + k] = damp * 0.5 * (y[i - length : i - length + k] + y[i - length - 1 : i - length - 1 + k])
        i += k
    y = y[1:]
    out = np.interp(np.arange(n) * true / freq, np.arange(len(y)), y)
    # A body: cut the rumble and the fizz.
    out = highpass(lowpass(out, 1900 + 1200 * bright), 70)
    fade = min(n, int(0.03 * SR))
    out[-fade:] *= np.linspace(1, 0, fade)
    return out


_string_cache = {}


def strum(notes, direction, level, ring):
    """One strum: the strings a few milliseconds apart, damped after `ring` seconds."""
    order = notes if direction == "d" else list(reversed(notes))
    gap = 0.011 if direction == "d" else 0.008
    length = ring + 0.08
    total = int((length + gap * len(order)) * SR)
    out = np.zeros(total)
    for k, note in enumerate(order):
        key = (note, round(ring, 2), direction)
        if key not in _string_cache:
            _string_cache[key] = string(midi(note), length, bright=0.45 if direction == "d" else 0.6)
        s = _string_cache[key]
        i = int(k * gap * SR)
        # Up strums catch the top strings harder; down strums the bass.
        w = (0.75 + 0.25 * k / len(order)) if direction == "u" else (1.0 - 0.15 * k / len(order))
        out[i : i + len(s)] += s * w
    # Palm mute: damp the tail after `ring`.
    d = int(ring * SR)
    if d < total:
        out[d:] *= np.exp(-np.arange(total - d) / (0.025 * SR))
    return out * level / max(1, len(notes) ** 0.5)


def pad(notes, dur):
    """A warm pad: detuned soft saws, low-passed, slow in and out."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for note in notes:
        for det in (-0.07, 0.07):
            f = midi(note + det)
            # A band-limited saw from a few harmonics (soft and dark).
            for h in range(1, 7):
                out += np.sin(2 * np.pi * f * h * t + rng.uniform(0, 6.28)) / (h**1.3)
    out = lowpass(out, 1100)
    a, r = int(0.35 * SR), int(0.5 * SR)
    env = np.ones(n)
    env[:a] = np.linspace(0, 1, a) ** 2
    env[-r:] *= np.linspace(1, 0, r)
    return out * env / (len(notes) * 6)


def bass_note(freq, dur, decay=0.55):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.18 * np.sin(4 * np.pi * freq * t) + 0.05 * np.sin(6 * np.pi * freq * t)
    env = np.minimum(1, t / 0.006) * np.exp(-t / decay)
    rel = min(n, int(0.04 * SR))
    env[-rel:] *= np.linspace(1, 0, rel)
    return np.tanh(1.4 * x * env) / np.tanh(1.4)


def kick():
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    f = 48 + 70 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.14)
    click = lowpass(rng.uniform(-1, 1, n) * np.exp(-t / 0.002), 2500) * 0.15
    return body + click


def clap():
    n = int(0.25 * SR)
    t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    env = np.zeros(n)
    for k, d in enumerate((0.0, 0.009, 0.018)):  # three hands
        i = int(d * SR)
        env[i:] += np.exp(-(t[: n - i]) / (0.004 if k < 2 else 0.06)) * (0.7 if k < 2 else 1.0)
    x = highpass(lowpass(noise * env, 3800), 1000)
    return x / (np.max(np.abs(x)) + 1e-9)


def shaker(accent):
    n = int(0.07 * SR)
    t = np.arange(n) / SR
    env = np.minimum(1, t / 0.012) * np.exp(-t / 0.022)
    x = highpass(lowpass(rng.uniform(-1, 1, n), 11000), 5500) * env
    return x / (np.max(np.abs(x)) + 1e-9) * (1.0 if accent else 0.55)


def conga(kind):
    n = int(0.4 * SR)
    t = np.arange(n) / SR
    f0 = 196 if kind == "lo" else 262
    f = f0 * (1 + 0.25 * np.exp(-t / 0.01))
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / (0.16 if kind == "lo" else 0.11))
    slap = highpass(rng.uniform(-1, 1, n) * np.exp(-t / 0.004), 1500) * 0.25
    return body + slap


def add(buf, x, at, gain=1.0):
    i = int(round(at * SR))
    if i >= len(buf) or i + len(x) <= 0:
        return
    if i < 0:
        x, i = x[-i:], 0
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i] * gain


def reverb(x, seconds=1.4, mix=0.18):
    """A soft room: convolution with decaying, darkened noise."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, n) * np.exp(-t / (seconds / 6.9))
    ir = lowpass(ir, 4500)
    ir[: int(0.012 * SR)] = 0  # a little pre-delay
    ir /= np.sqrt(np.sum(ir**2))
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - mix) + wet * mix * 2.2


def read_wav(path):
    with wave.open(path) as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    if ch == 2:
        data = data.reshape(-1, 2).mean(axis=1)
    if sr != SR:
        idx = np.arange(0, len(data), sr / SR)
        data = np.interp(idx, np.arange(len(data)), data)
    return data


def music_bed(total, groove_from, end_start):
    """The bed as a stereo pair: (left, right)."""
    n = int((total + 2.5) * SR)
    gtr, padb, bass, kicks, perc_l, perc_r = (np.zeros(n) for _ in range(6))
    pump = np.ones(n)
    kick_s, clap_s = kick(), clap()
    conga_s = {k: conga(k) for k in ("lo", "hi")}
    bars = int(np.ceil((end_start + 0.01) / BAR)) + 1
    # Bars line up so a downbeat lands on the first shot (groove_from).
    first = groove_from - BAR * np.ceil(groove_from / BAR)
    b = 0
    while True:
        t0 = first + b * BAR
        if t0 >= end_start:
            break
        b += 1
        chord = CHORDS[(b - 1) % 4]
        groove = t0 >= groove_from - 1e-6
        # Pad, every bar (and over the title).
        add(padb, pad(PAD[(b - 1) % 4], BAR + 0.6), t0 - 0.05, 1.0)
        # Guitar: in the intro only the downbeats ring; then the full strum.
        pattern = STRUM if groove else [(0, "d", 0.8), (6, "d", 0.6), (12, "d", 0.55)]
        for s, d, lv in pattern:
            ring = 0.16 if groove and s not in (0, 12) else 0.42
            add(gtr, strum(chord["guitar"], d, lv, ring), step_time(t0, s))
        if not groove:
            continue
        for s, iv, lv in BASS:
            add(bass, bass_note(midi(chord["root"] + iv), STEP * (3 if s != 14 else 2) * 0.95), step_time(t0, s), lv)
        for k in range(4):
            at = t0 + k * BEAT
            add(kicks, kick_s, at)
            i = int(at * SR)
            # The pump: duck pad and guitar 3.5 dB at each kick, back over a beat.
            seg = min(n - i, int(BEAT * SR))
            if seg > 0:
                ts = np.arange(seg) / (BEAT * SR)
                pump[i : i + seg] = np.minimum(pump[i : i + seg], 1 - 0.33 * (1 - ts) ** 2.2)
            if k in (1, 3):
                add(perc_r, clap_s, at, 0.25)
                add(perc_l, clap_s, at + 0.004, 0.2)
        for s in range(16):
            add(perc_r, shaker(s % 2 == 0 and s % 4 == 2), step_time(t0, s), 0.13)
        for s, kind in CONGA:
            add(perc_l, conga_s[kind], step_time(t0, s), 0.22)

    # The end: one last D strum that rings, over a held pad.
    end_len = total - end_start + 2.0
    add(gtr, strum(CHORDS[0]["guitar"] + [69, 74], "d", 1.0, end_len), end_start)
    add(padb, pad([57, 62, 66, 69], end_len), end_start, 1.1)
    add(bass, bass_note(midi(38), end_len, decay=1.2), end_start, 0.7)

    # The guitar and pad open up over the first shot instead of a riser.
    ramp = np.clip((np.arange(n) / SR - (groove_from - 2.0)) / 2.0, 0, 1)
    # The guitar's body: warmth under 300 Hz, the pick's edge taken off.
    gtr = eq(gtr, {80: 0, 150: 5, 300: 3, 700: 0, 1500: -3, 3000: -6, 6000: -10})
    gtr = gtr * (0.65 + 0.35 * ramp) * pump
    padb = padb * pump
    # Balance (by ear-equivalent RMS targets), then the room.
    def norm(x, rms):
        r = np.sqrt(np.mean(x[x != 0] ** 2)) if np.any(x) else 1
        return x * rms / (r + 1e-12)

    gtr = norm(gtr, 0.11)
    padb = norm(padb, 0.06)
    bass = norm(bass, 0.055)
    kicks = norm(kicks, 0.06)
    perc_l = norm(perc_l, 0.035)
    perc_r = norm(perc_r, 0.035)
    # Guitar a little left of centre and wide (a 12 ms copy right); pad wide; bass and kick centre.
    d = int(0.012 * SR)
    gtr_r = np.concatenate([np.zeros(d), gtr[:-d]]) * 0.8
    pad_r = np.concatenate([np.zeros(int(0.017 * SR)), padb[: -int(0.017 * SR)]])
    left = gtr + padb + bass + kicks + perc_l + perc_r * 0.35
    right = gtr_r + pad_r + bass + kicks + perc_r + perc_l * 0.35
    # Room for the voice: a little less 1 kHz, and less air on the shaker.
    tone = {60: 0, 500: 0, 1000: -4, 1600: -3, 2500: -1, 8000: -1, 14000: -4, 18000: -8}
    left, right = reverb(eq(left, tone)), reverb(eq(right, tone))
    # Fade in, and out after the last chord.
    fi = int(1.0 * SR)
    for ch in (left, right):
        ch[:fi] *= np.linspace(0, 1, fi)
        fo = int(2.5 * SR)
        e = int((total + 0.3) * SR)
        ch[e - fo : e] *= np.linspace(1, 0, fo)
        ch[e:] = 0
    return left, right


def write(path, stereo):
    with wave.open(path, "w") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(stereo, -1, 1) * 32767).astype(np.int16).tobytes())


def master(stereo):
    """-16 LUFS (pyloudnorm), peaks held under -1 dBFS by a soft limiter."""
    try:
        import pyloudnorm

        lufs = pyloudnorm.Meter(SR).integrated_loudness(stereo)
        stereo = stereo * 10 ** ((-16 - lufs) / 20)
    except ImportError:
        stereo = stereo * 0.7 / (np.max(np.abs(stereo)) + 1e-9)
    ceiling = 10 ** (-1 / 20)
    knee = 0.75 * ceiling
    over = np.abs(stereo) > knee
    stereo[over] = np.sign(stereo[over]) * (knee + (ceiling - knee) * np.tanh((np.abs(stereo[over]) - knee) / (ceiling - knee)))
    return stereo


def main():
    args = sys.argv[1:]
    if "--music-only" in args:
        secs = float(args[args.index("--music-only") + 1])
        l, r = music_bed(secs, 4.0, secs - 4.0)
        out = os.path.join(BUILD, "music-preview.wav")
        write(out, master(np.stack([l, r], axis=1)))
        print(out)
        return
    tl = json.load(open(os.path.join(BUILD, "timeline.json")))
    total = tl["total"]
    left, right = music_bed(total, tl.get("title_end", 4.0), tl.get("end_start", total - 6))
    n = len(left)

    # The voice, and the music stepping back under it.
    voice = np.zeros(n)
    duck = np.zeros(n)
    for line in tl.get("lines", []):
        v = read_wav(os.path.join(ROOT, line["file"]))
        add(voice, v, line["start"])
        i = int(line["start"] * SR)
        duck[max(0, i - int(0.25 * SR)) : i + len(v) + int(0.15 * SR)] = 1
    # Quick down, slower back up, on a 1 ms grid.
    step = SR // 1000
    grid = duck[::step]
    g = np.empty_like(grid)
    acc = 0.0
    kd, ku = np.exp(-1 / 80), np.exp(-1 / 220)
    for i, x in enumerate(grid):
        k = kd if x > acc else ku
        acc = k * acc + (1 - k) * x
        g[i] = acc
    gain = 10 ** (-9.5 * np.interp(np.arange(n), np.arange(len(g)) * step, g) / 20)

    music = np.stack([left, right], axis=1)
    # The version without a voice: the bed alone, full level (build/demo/music.wav).
    write(os.path.join(BUILD, "music.wav"), master(music.copy()))
    music *= 0.16 / (np.sqrt(np.mean(music**2)) + 1e-9)  # about -16 dBFS RMS before ducking
    voice *= 0.7 / (np.max(np.abs(voice)) + 1e-9)
    stereo = music * gain[:, None] + voice[:, None]
    stereo = master(stereo)
    out = os.path.join(BUILD, "mix.wav")
    write(out, stereo)
    print(out, f"{n / SR:.1f} s")


if __name__ == "__main__":
    sys.exit(main())
