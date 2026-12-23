"""Local voice worker. A line of trusted JSON in, an in-memory WAV out."""
import base64
import io
import json
import os
from pathlib import Path
import re
import sys
import wave

ROOT = Path(__file__).resolve().parent.parent / '互动直播V8' / 'voice-runtime'
# The preview host uses the stock Mandarin zm_010. Its speed is applied here
# once. The personal MLX engine lives in a separate process on the home Mac.
VOICES = {'一二': (11, 1.087, 1.0), '布布': (8, 1.16, .986),
          '主持人': (59, 1., 1.25)}
NUM = '零一二三四五六七八九'


def number(match):
    """Read game counts as numbers, e.g. 10, 101, 180, 1004."""
    digits = str(int(match.group()))
    if digits == '0':
        return NUM[0]
    parts = []
    zero = False
    for i, digit in enumerate(digits):
        power = len(digits) - i - 1
        if digit == '0':
            zero = True
            continue
        if zero:
            parts.append(NUM[0])
            zero = False
        if not (i == 0 and power == 1 and digit == '1'):
            parts.append(NUM[int(digit)])
        parts.append(('', '十', '百', '千')[power])
    return ''.join(parts)


def spoken(text):
    if not isinstance(text, str) or not re.fullmatch(
            r'[\u3400-\u9fff0-9，。！？、…～「」“”]{2,48}', text):
        raise ValueError()
    if re.search(r'\d{5}', text) or not re.search(r'[\u3400-\u9fff]', text):
        raise ValueError()
    line = re.sub(r'[0-9]+', number, text)
    line = line.translate(str.maketrans('～…', '。，', '「」“”'))
    return re.sub('[，。！？、]{2,}', '，', line)


def main():
    # Keep native library output off the response pipe even during startup.
    stream = os.fdopen(os.dup(sys.stdout.fileno()), 'wb', buffering=0)
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    packages = ROOT.parent.parent / '.mac-runtime' / 'packages' if sys.platform == 'darwin' else ROOT / 'packages'
    sys.path.insert(0, str(packages))
    import sherpa_onnx as so
    import numpy as np
    from fractions import Fraction
    from scipy.signal import butter, sosfilt, resample_poly
    folder = ROOT / 'kokoro-int8-multi-lang-v1_1'
    kokoro = so.OfflineTtsKokoroModelConfig(
        model=str(folder / 'model.int8.onnx'), voices=str(folder / 'voices.bin'),
        tokens=str(folder / 'tokens.txt'), lexicon=str(folder / 'lexicon-zh.txt'))
    config = so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(
        kokoro=kokoro, num_threads=3, provider='cpu', debug=False), max_num_sentences=1)
    if not config.validate():
        raise ValueError('voice config')
    model = so.OfflineTts(config)

    def synthesize(line, sid, speed, pitch):
        result = model.generate(line, sid=sid, speed=speed)
        if result.sample_rate != 24000:
            raise ValueError('sample rate')
        x = np.asarray(result.samples)
        nz = np.flatnonzero(abs(x) > .005)
        if len(nz) < 250:
            raise ValueError('empty speech')
        x = x[max(0,nz[0]-960):nz[-1]+1800]
        ratio = Fraction(1/pitch).limit_denominator(350)
        a = resample_poly(x, ratio.numerator, ratio.denominator).astype(float)
        a = sosfilt(butter(2, [95,9700], btype='bandpass', fs=24000, output='sos'), a)
        nz = np.flatnonzero(abs(a) > .0035)
        a = a[max(0,nz[0]-560):nz[-1]+1500]
        a *= .127/np.sqrt(np.mean(a*a)+1e-10)
        a = .89*np.tanh(a/.89)
        a[:220] *= np.linspace(0,1,220)
        a[-380:] *= np.linspace(1,0,380)
        return np.int16(np.round(np.clip(a,-.93,.93)*32767))
    for raw in sys.stdin.buffer:
        result = b''
        try:
            packet = json.loads(raw)
            sid, pitch, speed = VOICES[packet['speaker']]
            line = spoken(packet['text'])
            samples = synthesize(line, sid, speed, pitch)
            if not 2400 <= len(samples) <= 16 * 24000:
                raise ValueError()
            with io.BytesIO() as buf:
                with wave.open(buf, 'wb') as out:
                    out.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
                    out.writeframes(samples.astype('<i2', copy=False).tobytes())
                result = base64.b64encode(buf.getvalue())
        except Exception:
            pass
        stream.write(result + b'\n')


if __name__ == '__main__':
    main()
