"""Single-owner MLX engine. No web services, microphones, or default audio routes."""
import os
import time
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false")
ROOT = Path.home() / "Library/Application Support/BearRun"
VOICE = ROOT / "host-voice"
MODEL = ROOT / "host-runtime/Qwen3-TTS-12Hz-0.6B-Base-4bit"
EXAMPLES = {
    "half": ("三个昵称 · 半圈", "小禾、小松、小团子，今天先跑半圈，再去看操场边的花。"),
    "one": ("三个昵称 · 一圈", "小禾、小松、小团子，今天先跑一圈，再去看操场边的花。"),
    "welcome": ("长昵称", "欢迎爱吃草莓蛋糕的小月亮，来，跟上队伍！"),
    "time": ("报时", "现在是晚上八点零五分。"),
    "soft": ("轻声安慰", "别着急，慢慢来，我在终点等你。"),
    "race": ("兴奋解说", "最后一个弯了，快看，他追上来了！"),
}

class Canceled(Exception):
    pass

class Engine:
    model = None

    def synth(self, audio_path, transcript, text, progress=lambda **_: None,
              stopped=lambda: False, seed=42):
        begin = time.monotonic()
        def elapsed():
            return round(time.monotonic() - begin, 3)
        if not text.strip() or len(text)>100 or not transcript.strip() or len(transcript)>500:
            raise ValueError("text")
        import mlx.core as mx
        import numpy as np
        import soundfile as sf
        if self.model is None:
            if not (MODEL / "model.safetensors").is_file():
                raise FileNotFoundError("model")
            from mlx_audio.tts.utils import load_model
            mx.set_cache_limit(512 * 1024**2)
            model = load_model(str(MODEL))
            if not model.speech_tokenizer.has_encoder or model.speaker_encoder is None:
                raise RuntimeError("encoder")
            self.model = model
        started = elapsed()
        if stopped():
            raise Canceled()
        info = sf.info(audio_path)
        if not 1 <= info.duration <= 30 or info.channels != 1 or info.samplerate != 24000:
            raise ValueError("reference")
        ref, _ = sf.read(audio_path, dtype="float32")
        if not np.isfinite(ref).all() or np.max(np.abs(ref))<0.005:
            raise ValueError("silent")
        mx.reset_peak_memory()
        mx.random.seed(seed)
        parts = []
        sr = None
        limit = max(100, min(500, len(text) * 7 + 42))
        tokens = 0
        progress(load=started)
        for piece in self.model.generate(text=text, lang_code="chinese", ref_audio=mx.array(ref),
                                         ref_text=transcript, temperature=0.7, top_k=40,
                                         stream=True, streaming_interval=0.64, max_tokens=limit):
            if stopped():
                raise Canceled()
            chunk = np.asarray(piece.audio, dtype=np.float32).reshape(-1)
            if not len(chunk):
                continue
            if not parts:
                first = elapsed()
                sr = int(piece.sample_rate)
                progress(first=first)
            if sr != int(piece.sample_rate):
                raise RuntimeError("rate")
            parts.append(chunk)
            tokens += int(piece.token_count)
            progress(seconds=round(sum(map(len, parts)) / sr, 3))
        if not parts or tokens >= limit:
            raise RuntimeError("incomplete")
        samples = np.concatenate(parts)
        peak = float(np.max(np.abs(samples)))
        if not np.isfinite(peak) or peak < 0.005:
            raise RuntimeError("silence")
        samples *= min(3., 0.85 / peak)
        metrics = dict(chars=len(text), load=started, first=first, total=elapsed(),
                       seconds=round(len(samples)/sr, 3), rate=sr,
                       peakMB=round(mx.get_peak_memory()/1e6))
        return samples, sr, metrics
