"""In-memory speech for the Mac stage. No listener, recorder or audio output."""
import base64
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import wave

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1] / "跑操团V12"
FFMPEG = HERE.parents[1] / ".mac-runtime" / "ffmpeg"
TEMPO = 1.25

# -I deliberately excludes the cwd and user site-packages.
sys.path[:0] = [str(HERE), str(GAME)]
from engine import Engine, VOICE, Canceled
from speak import spoken


def configured_voice(profile):
    if not re.fullmatch(r"[0-9]{8}-[0-9]{4}", profile):
        raise ValueError("profile")
    directory = VOICE / profile
    audio, source = directory / "reference.wav", directory / "reference.txt"
    if (directory.is_symlink() or source.is_symlink() or audio.is_symlink() or
            not audio.is_file() or not source.is_file() or source.stat().st_size > 6000):
        raise ValueError("reference")
    transcript = source.read_text(encoding="utf8").strip()
    if not 1 <= len(transcript) <= 500:
        raise ValueError("transcript")
    return audio, transcript


def encode_wave(samples, rate):
    import numpy as np
    if (samples.ndim != 1 or not 8000 <= rate <= 192000 or
            not 0 < len(samples) <= 20 * rate or not np.isfinite(samples).all()):
        raise ValueError("format")
    pcm = subprocess.run(
        [str(FFMPEG), "-nostdin", "-v", "error", "-threads", "1", "-filter_threads", "1",
         "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0",
         "-af", f"atempo={TEMPO}", "-ar", "24000", "-f", "s16le", "pipe:1"],
        input=samples.astype("<f4", copy=False).tobytes(), stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, check=True, timeout=2).stdout
    if (len(pcm) % 2 or not 4800 <= len(pcm) <= 16 * 48000 or
            np.count_nonzero(np.abs(np.frombuffer(pcm, "<i2")) > 160) < 250):
        raise ValueError("audio")
    with io.BytesIO() as data:
        with wave.open(data, "wb") as out:
            out.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            out.writeframes(pcm)
        return base64.b64encode(data.getvalue())


def generate(engine, ref, packet):
    if (not isinstance(packet, dict) or packet.keys() != {"text", "ms"} or
            type(packet["ms"]) is not int or not 0 < packet["ms"] <= 9000):
        raise ValueError("request")
    until = time.monotonic() + packet["ms"] / 1000
    def expired():
        return time.monotonic() >= until
    samples, rate, _ = engine.synth(*ref, spoken(packet["text"]), stopped=expired)
    if expired():
        raise Canceled()
    return encode_wave(samples, rate)


def main():
    # Native libraries may print progress. Only the two explicit writes
    # below reach the parent process.
    stream = os.fdopen(os.dup(sys.stdout.fileno()), "wb", buffering=0)
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    ref = configured_voice(sys.stdin.buffer.readline(32).decode("ascii").strip())
    engine = Engine()
    # Compile the first generation before accepting any viewer's reply.
    # The probe is never stored or played.
    engine.synth(*ref, "准备出发。")
    stream.write(b"READY\n")
    for raw in sys.stdin.buffer:
        try:
            audio = generate(engine, ref, json.loads(raw))
        except Exception:
            audio = b""
        stream.write(audio + b"\n")


if __name__ == "__main__":
    main()
