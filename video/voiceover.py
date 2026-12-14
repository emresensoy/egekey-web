#!/usr/bin/env python3
"""Reads narration.srt aloud with Kokoro-82M (local, CPU) and writes one narration track
that keeps every cue inside its subtitle window.

    <venv>/bin/python video/voiceover.py ../docs/video [voice]

Each cue is spoken from its start time. A cue that would run past the next cue is regenerated
faster (up to 1.3x). Writes <dir>/narration.wav (24 kHz mono) and prints each cue's fit.
The spoken text differs from the subtitle only where a name needs a pronunciation hint.
"""
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

RATE = 24000
GAP = 0.15  # seconds of silence kept before the next cue
MAX_SPEED = 1.3

# Subtitle text -> spoken text. Phonemes in [word](/IPA/) are misaki's override syntax.
SAY = [
    (r"\bEgeKey's\b", "[EgeKey's](/ˈɛɡɛkiz/)"),
    (r"\bEgeKey\b", "[EgeKey](/ˈɛɡɛki/)"),
    (r"\bNXP SE050\b", "N X P S E zero fifty"),
    (r"\bSE050\b", "S E zero fifty"),
    (r"\bESP32-S3\b", "E S P thirty-two S three"),
    (r"\bTerminal 3\b", "Terminal Three"),
    (r"\bStep 5\b", "Step five"),
    (r"\bDID\b", "D I D"),
    (r"\bMCP\b", "M C P"),
    (r"\bADK\b", "A D K"),
    (r"\bBOOT\b", "boot"),
    (r"\bDoraHacks\b", "Dora Hacks"),
    (r"\bEthereum\b", "[Ethereum](/ɪθˈɪɹiəm/)"),
]


def spoken(text: str) -> str:
    for pat, rep in SAY:
        text = re.sub(pat, rep, text)
    return text


def cues(srt: str):
    t = lambda s: (lambda h, m, rest: int(h) * 3600 + int(m) * 60 + float(rest.replace(",", ".")))(*s.split(":"))
    for block in srt.strip().split("\n\n"):
        lines = block.strip().splitlines()
        a, b = (x.strip() for x in lines[1].split("-->"))
        yield t(a), t(b), " ".join(lines[2:])


def say(pipe, text, voice, speed):
    parts = [np.asarray(audio) for _, _, audio in pipe(text, voice=voice, speed=speed)]
    audio = np.concatenate(parts)
    # trim leading/trailing silence so the cue starts on its timestamp
    loud = np.nonzero(np.abs(audio) > 0.01)[0]
    return audio[max(loud[0] - 240, 0): loud[-1] + 2400] if len(loud) else audio


def main():
    d = Path(sys.argv[1])
    voice = sys.argv[2] if len(sys.argv) > 2 else "af_heart"
    pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    cs = list(cues((d / "narration.srt").read_text()))
    end = max(b for _, b, _ in cs) + 1.0
    track = np.zeros(int(end * RATE), dtype=np.float32)
    for i, (start, stop, text) in enumerate(cs):
        limit = (cs[i + 1][0] if i + 1 < len(cs) else end) - start - GAP
        speed, audio = 1.0, say(pipe, spoken(text), voice, 1.0)
        if len(audio) / RATE > limit:
            speed = min(MAX_SPEED, len(audio) / RATE / limit * 1.03)
            audio = say(pipe, spoken(text), voice, speed)
        dur = len(audio) / RATE
        flag = "" if dur <= limit else "  OVER"
        print(f"{i + 1:2d} {start:6.1f}s {dur:5.2f}/{limit:5.2f}s x{speed:.2f}{flag}  {text[:60]}")
        s = int(start * RATE)
        track[s: s + len(audio)] += audio[: len(track) - s]
    peak = np.max(np.abs(track))
    sf.write(d / "narration.wav", track * (0.89 / peak if peak else 1), RATE)
    print(f"wrote {d / 'narration.wav'} ({end:.1f}s, voice {voice})")


if __name__ == "__main__":
    main()
