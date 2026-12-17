"""When each word of the demo film's narration is spoken, for the voiceover version's
word-by-word captions (docs/plans/demo-video.md).

    python3 -I demo/words.py     # reads demo/narration.json and build/demo/voice/*.wav,
                                 # writes build/demo/words.json

The words are the script's own (so the captions read exactly as written); their times come
from transcribing each line with faster-whisper (small.en, word timestamps). When the
transcription splits or joins words differently ("One tap" heard as "OneTap"), the script's
words share the spoken stretch in proportion to their length.
"""

import json
import os
import re

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BUILD = os.path.join(ROOT, "build", "demo")


def main():
    lines = json.load(open(os.path.join(ROOT, "demo", "narration.json")))["lines"]
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    out = {}
    for key, text in lines.items():
        audio, sr = sf.read(os.path.join(BUILD, "voice", f"{key}.wav"), dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        audio16 = np.interp(np.arange(0, len(audio), sr / 16000), np.arange(len(audio)), audio).astype("float32")
        segs, _ = model.transcribe(audio16, beam_size=5, word_timestamps=True)
        heard = [w for s in segs for w in s.words]
        words = text.split()
        if len(heard) == len(words):
            times = [(w.start, w.end) for w in heard]
        else:
            start = heard[0].start if heard else 0.0
            end = heard[-1].end if heard else len(audio) / sr
            weights = [len(re.sub(r"\W", "", w)) + 1 for w in words]
            total = sum(weights)
            times, at = [], start
            for wt in weights:
                d = (end - start) * wt / total
                times.append((at, at + d))
                at += d
        out[key] = [{"w": w, "s": round(s, 3), "e": round(e, 3)} for w, (s, e) in zip(words, times)]
        print(f"{key:10} {len(words)} words, {len(heard)} heard")
    json.dump(out, open(os.path.join(BUILD, "words.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
