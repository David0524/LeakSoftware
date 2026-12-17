"""The demo film's narration, spoken by Kokoro (an open-weights voice model, Apache 2.0).

    python3 -I demo/narrate.py [--model-dir DIR]

Reads demo/narration.json, writes build/demo/voice/<line>.wav and build/demo/voice.json (each
line's length in seconds, which demo/stage/film.js uses to time the shots). A line whose text
hasn't changed since its .wav was made is kept. Needs `pip install kokoro-onnx soundfile` and the
model files kokoro-v1.0.onnx and voices-v1.0.bin (from the kokoro-onnx project's model-files-v1.0
release) in --model-dir (default build/demo/kokoro).

The owner can replace any line with a recording of their own (a .wav of the same name), as the
launch film's ElevenLabs voice was; run again to measure it.
"""

import hashlib
import json
import os
import sys
import wave

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BUILD = os.path.join(ROOT, "build", "demo")
VOICE = os.path.join(BUILD, "voice")


def main():
    args = sys.argv[1:]
    model_dir = args[args.index("--model-dir") + 1] if "--model-dir" in args else os.path.join(BUILD, "kokoro")
    spec = json.load(open(os.path.join(ROOT, "demo", "narration.json")))
    os.makedirs(VOICE, exist_ok=True)
    stamp_file = os.path.join(VOICE, "stamps.json")
    stamps = json.load(open(stamp_file)) if os.path.exists(stamp_file) else {}
    kokoro = None
    lengths = {}
    for key, text in spec["lines"].items():
        out = os.path.join(VOICE, f"{key}.wav")
        stamp = hashlib.sha1(f"{spec['voice']}|{spec['speed']}|{text}".encode()).hexdigest()
        if not (os.path.exists(out) and stamps.get(key) == stamp):
            if kokoro is None:
                from kokoro_onnx import Kokoro

                kokoro = Kokoro(os.path.join(model_dir, "kokoro-v1.0.onnx"), os.path.join(model_dir, "voices-v1.0.bin"))
            import numpy as np
            import soundfile as sf

            # "sundeckpro.com" read as words.
            spoken = text.replace("sundeckpro.com", "sundeck pro dot com")
            samples, sr = kokoro.create(spoken, voice=spec["voice"], speed=spec["speed"], lang="en-us")
            # Trim the model's leading and trailing silence to 40 ms.
            loud = np.where(np.abs(samples) > 0.01)[0]
            if len(loud):
                pad = int(0.04 * sr)
                samples = samples[max(0, loud[0] - pad) : loud[-1] + pad]
            sf.write(out, samples, sr, subtype="PCM_16")
            stamps[key] = stamp
            print(f"spoke {key}")
        with wave.open(out) as w:
            lengths[key] = round(w.getnframes() / w.getframerate(), 3)
    json.dump(stamps, open(stamp_file, "w"), indent=1)
    json.dump(lengths, open(os.path.join(BUILD, "voice.json"), "w"), indent=1)
    print(f"{len(lengths)} lines, {sum(lengths.values()):.1f} s of speech")


if __name__ == "__main__":
    main()
