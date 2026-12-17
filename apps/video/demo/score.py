"""The demo film's soundtrack and mix (docs/plans/demo-video.md), made in code from nothing.

A light, warm bed for a product walk-through: 100 BPM in D major (D, A, Bm, G), a soft pad, a
plucked arpeggio, a round sub bass, a gentle kick and hats once the tour starts, a swell and a
soft hit into each chapter card, and a ringing chord on the end card. Under each narration line
the music steps back about 9 dB and comes back up between lines.

    python3 demo/score.py        # reads build/demo/timeline.json, writes build/demo/mix.wav

timeline.json (demo/narrate.py): {"total": s, "chapters": [s, ...], "title_end": s,
"end_start": s, "lines": [{"start": s, "file": "build/demo/voice/NN.wav"}, ...]}.
"""

import json
import os
import sys
import wave

import numpy as np

SR = 48000
ROOT = os.path.join(os.path.dirname(__file__), "..")
BUILD = os.path.join(ROOT, "build", "demo")
BPM = 100.0
BEAT = 60.0 / BPM
BAR = BEAT * 4

rng = np.random.default_rng(7)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# D, A, Bm, G: chord tones (MIDI), one bar each.
CHORDS = [
    [50, 57, 62, 66, 69],  # D
    [45, 57, 61, 64, 69],  # A
    [47, 54, 59, 62, 66],  # Bm
    [43, 55, 59, 62, 67],  # G
]


def env_adsr(n, a, d, s, r, sr=SR):
    a, d, r = int(a * sr), int(d * sr), int(r * sr)
    e = np.full(n, s, dtype=np.float64)
    a = min(a, n)
    e[:a] = np.linspace(0, 1, a, endpoint=False)
    d2 = min(d, max(0, n - a))
    e[a : a + d2] = np.linspace(1, s, d2, endpoint=False)
    if r > 0:
        rr = min(r, n)
        e[n - rr :] *= np.linspace(1, 0, rr)
    return e


def lp_fast(x, cutoff):
    """A smooth 12 dB/octave low-pass, done in the frequency domain (no scipy)."""
    n = len(x)
    f = np.fft.rfftfreq(n * 2, 1 / SR)
    X = np.fft.rfft(np.concatenate([x, np.zeros(n)]))
    H = 1 / (1 + (f / cutoff) ** 4) ** 0.5
    return np.fft.irfft(X * H)[:n]


def hp_fast(x, cutoff):
    n = len(x)
    f = np.fft.rfftfreq(n * 2, 1 / SR)
    X = np.fft.rfft(np.concatenate([x, np.zeros(n)]))
    H = (f / cutoff) ** 2 / (1 + (f / cutoff) ** 4) ** 0.5
    return np.fft.irfft(X * H)[:n]


def saw(freq, n, phase=0.0):
    t = np.arange(n) / SR
    return 2 * ((t * freq + phase) % 1.0) - 1


def pad_note(freqs, n):
    out = np.zeros(n)
    for f in freqs:
        for det in (-0.09, 0.0, 0.08):
            out += saw(f * 2 ** (det / 12), n, rng.random()) * 0.18
    out = lp_fast(out, 1400)
    return out * env_adsr(n, 0.6, 0.4, 0.85, 0.8)


def pluck(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2 * t) + 0.12 * np.sin(2 * np.pi * freq * 3 * t)
    e = np.exp(-t * 7.0) * np.minimum(1, t / 0.004)
    return tone * e * 0.5


def kick(n=int(0.35 * SR)):
    t = np.arange(n) / SR
    f = 50 + 90 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9) * 0.9


def hat(n=int(0.06 * SR)):
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    return hp_fast(noise, 7000) * np.exp(-t * 60) * 0.18


def swell(dur):
    """Filtered noise rising into a chapter card."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    lo = lp_fast(noise, 3000) - lp_fast(noise, 300)
    return lo * (t**2.2) * 0.22


def hit(dur=2.5):
    n = int(dur * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 55 * t) * np.exp(-t * 3.5) * 0.6
    air = lp_fast(rng.standard_normal(n), 2500) * np.exp(-t * 2.2) * 0.12
    return body + air


def add(buf, x, at):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i]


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


def main():
    tl = json.load(open(os.path.join(BUILD, "timeline.json")))
    total = tl["total"]
    n = int((total + 1.5) * SR)
    music = np.zeros(n)
    groove_from = tl.get("title_end", 10.0)
    end_start = tl.get("end_start", total - 6)

    bars = int(total / BAR) + 2
    for b in range(bars):
        t0 = b * BAR
        if t0 > end_start + BAR:
            break
        chord = CHORDS[b % 4]
        # The pad, every bar.
        add(music, pad_note([midi(x) for x in chord[1:4]], int(BAR * SR) + int(0.8 * SR)) * 0.55, t0)
        # The sub bass, on the root.
        nb = int(BAR * SR)
        tb = np.arange(nb) / SR
        bass = np.sin(2 * np.pi * midi(chord[0] - 12) * tb) * env_adsr(nb, 0.02, 0.2, 0.7, 0.2) * 0.32
        if t0 >= groove_from:
            add(music, bass, t0)
        # The arpeggio: eighths up the chord, from the start (softer in the intro).
        arp = [chord[1], chord[2], chord[3], chord[4], chord[3] + 12 if chord[3] + 12 < 84 else chord[2], chord[4], chord[3], chord[2]]
        for k, note in enumerate(arp):
            at = t0 + k * BEAT / 2
            level = 0.22 if t0 >= groove_from else 0.14
            add(music, pluck(midi(note + 12), 0.5) * level, at)
        # Drums once the tour starts, but not on the end card.
        if groove_from <= t0 < end_start:
            for k in range(4):
                if k in (0, 2):
                    add(music, kick() * 0.55, t0 + k * BEAT)
            for k in range(8):
                if k % 2 == 1:
                    add(music, hat(), t0 + k * BEAT / 2)

    # Chapter swells and hits.
    for c in tl.get("chapters", []):
        add(music, swell(1.6), c - 1.6)
        add(music, hit(), c)
    # The end: a held D chord with a hit.
    add(music, hit(3.5), end_start)
    end_len = int((total - end_start + 1.5) * SR)
    add(music, pad_note([midi(x) for x in [62, 66, 69, 74]], end_len) * 0.8, end_start)
    for k, note in enumerate([62, 66, 69, 74, 78]):
        add(music, pluck(midi(note + 12), 2.0) * 0.25, end_start + k * 0.12)

    # Fade in and out.
    fi = int(1.2 * SR)
    music[:fi] *= np.linspace(0, 1, fi)
    fo = int(3.0 * SR)
    music[-fo:] *= np.linspace(1, 0, fo)

    # The voice, and the music stepping back under it.
    voice = np.zeros(n)
    duck = np.zeros(n)
    for line in tl.get("lines", []):
        v = read_wav(os.path.join(ROOT, line["file"]))
        add(voice, v, line["start"])
        i = int(line["start"] * SR)
        duck[max(0, i - int(0.25 * SR)) : i + len(v) + int(0.15 * SR)] = 1
    # Smooth the ducking (quick down, slower back up), on a 1 ms grid.
    acc = 0.0
    # Blockwise smoothing for speed: compute on a 1 ms grid, then interpolate.
    step = SR // 1000
    grid = duck[::step]
    g = np.empty_like(grid)
    kd = np.exp(-1 / (0.08 * 1000))
    ku = np.exp(-1 / (0.18 * 1000))
    for i, x in enumerate(grid):
        k = kd if x > acc else ku
        acc = k * acc + (1 - k) * x
        g[i] = acc
    sm = np.interp(np.arange(n), np.arange(len(g)) * step, g)
    gain = 10 ** (-9.5 * sm / 20)

    music_rms = np.sqrt(np.mean(music**2)) + 1e-9
    music *= 0.11 / music_rms  # about -19 dBFS RMS before ducking
    voice_peak = np.max(np.abs(voice)) + 1e-9
    voice *= 0.7 / voice_peak

    mix = music * gain + voice
    peak = np.max(np.abs(mix))
    if peak > 0.89:
        mix *= 0.89 / peak
    out = os.path.join(BUILD, "mix.wav")
    stereo = np.stack([mix, mix], axis=1)
    # A touch of width on the music: delay the right channel's music by 9 ms.
    d = int(0.009 * SR)
    stereo[d:, 1] = (music * gain)[:-d] + voice[d:]
    stereo[:d, 1] = voice[:d]
    # -16 LUFS (pyloudnorm if installed), peaks held under -1 dBFS by a soft limiter.
    try:
        import pyloudnorm

        lufs = pyloudnorm.Meter(SR).integrated_loudness(stereo)
        stereo *= 10 ** ((-16 - lufs) / 20)
    except ImportError:
        pass
    ceiling = 10 ** (-1 / 20)
    over = np.abs(stereo) > 0.75 * ceiling
    stereo[over] = np.sign(stereo[over]) * (
        0.75 * ceiling + 0.25 * ceiling * np.tanh((np.abs(stereo[over]) - 0.75 * ceiling) / (0.25 * ceiling))
    )
    with wave.open(out, "w") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype(np.int16).tobytes())
    print(out, f"{len(mix) / SR:.1f} s")


if __name__ == "__main__":
    sys.exit(main())
