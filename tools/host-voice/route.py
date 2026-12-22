"""One fresh PortAudio enumeration per request. Only BlackHole may be captured."""
import json
import sys
import time

VIRTUAL = "BlackHole 2ch"

def outputs(devices):
    return sorted({d["name"] for d in devices if d["max_output_channels"] >= 2
                   and sum(x["name"] == d["name"] for x in devices) == 1})

def choose(devices, name, record):
    if not name or name not in outputs(devices):
        raise ValueError("unavailable")
    d = next(x for x in devices if x["name"] == name)
    if record and (name != VIRTUAL or d["max_input_channels"] != 2 or d["max_output_channels"] != 2):
        raise ValueError("input")
    return d["index"], int(round(d["default_samplerate"]))

def stereo(raw, source, rate, level):
    import numpy as np
    import soxr
    if not 0 < level <= 100 or raw.ndim != 1 or not np.isfinite(raw).all():
        raise ValueError("audio")
    data = soxr.resample(raw, source, rate, quality="HQ") if rate != source else raw.copy()
    return np.repeat(np.clip(data * (level / 100), -0.98, 0.98)[:, None], 2, axis=1).astype("float32")

def tones(rate):
    import numpy as np
    part = int(.2 * rate)
    t = np.arange(part) / rate
    def ping(f):
        return .24 * np.sin(2 * np.pi * f * t) * np.hanning(part)
    return np.concatenate((ping(660), np.zeros(part), ping(990))).astype("float32")

def compare(sent, recorded, rate):
    """Require aligned, isolated stereo including quiet margins. Store no captured audio."""
    import numpy as np
    if (rate <= 0 or sent.ndim != 2 or recorded.ndim != 2 or not len(sent)
            or sent.shape[1]!=2 or recorded.shape[1]!=2 or len(recorded)<len(sent)
            or not np.isfinite(sent).all() or not np.isfinite(recorded).all()
            or not np.array_equal(sent[:,0],sent[:,1]) or np.max(abs(recorded)) < 0.0001):
        return dict(ok=False, correlation=0.)
    src = sent[:, 0].astype(float)
    scores, offsets = [], []
    size = 1 << (len(recorded)+len(src)-2).bit_length()
    spectrum = np.fft.rfft(src[::-1], size)
    for y in recorded.T:
        y = y.astype(float)
        corr = np.fft.irfft(np.fft.rfft(y,size)*spectrum,size)[len(src)-1:len(y)]
        i = int(np.argmax(corr))
        offsets.append(i)
        segment = y[i:i+len(src)]
        score = float(corr[i] / max(1e-12, np.linalg.norm(src)*np.linalg.norm(segment)))
        margins = np.concatenate((y[:max(0, i-rate//50)], y[i+len(src)+rate//50:]))
        if (i < rate//12 or len(y)-i-len(src)<rate//12 or
                np.max(abs(margins), initial=0.) > .002 or np.max(abs(segment)) < .0001):
            score = 0.
        scores.append(score)
    if abs(offsets[0]-offsets[1])>rate*.001:
        return dict(ok=False,correlation=0.)
    return dict(ok=min(scores)>.98, correlation=round(min(scores), 4))

def send(**values):
    print(json.dumps(values, allow_nan=False),flush=True)

def play(name, path, level, record):
    import numpy as np
    import sounddevice as sd
    import soundfile as sf
    from threading import Event
    # Reopen by unique name, never use the default device. Preserve its current rate.
    device, rate = choose(list(sd.query_devices()), name, record)
    if path == "tone":
        if name != VIRTUAL or not record:
            raise ValueError("tone")
        raw,sr = tones(rate), rate
    else:
        raw,sr = sf.read(path,dtype="float32")
    if not 8000 <= rate <= 192000 or not len(raw) or len(raw) > sr*60:
        raise ValueError("duration")
    data = stereo(raw, sr, rate, level)
    leading, tail = (int(.40*rate),int(.65*rate)) if record else (int(.04*rate),int(.06*rate))
    buf = np.pad(data, ((leading,tail),(0,0)))
    capture = np.zeros_like(buf) if record else None
    done = Event()
    offset, errors, dac = 0, 0, None
    def callback(outdata, frames, timing, status, incoming=None):
        nonlocal offset, errors, dac
        n = min(frames,len(buf)-offset)
        if status and offset>0:
            errors += 1
        if dac is None:
            dac = time.monotonic()+max(0,timing.outputBufferDacTime-timing.currentTime)+leading/rate
        outdata.fill(0)
        outdata[:n] = buf[offset:offset+n]
        if record:
            capture[offset:offset+n] = incoming[:n]
        offset += n
        if offset >= len(buf):
            raise sd.CallbackStop()
    def duplex(indata, outdata, frames, timing, status):
        callback(outdata, frames, timing, status, indata)
    config = dict(device=device, samplerate=rate, channels=2, dtype="float32")
    sd.check_output_settings(**config)
    if record:
        sd.check_input_settings(**config)
    if choose(list(sd.query_devices()),name,record) != (device,rate):
        raise ValueError("changed")
    factory = sd.Stream if record else sd.OutputStream
    with factory(**config, callback=duplex if record else callback, finished_callback=done.set) as stream:
        if not done.wait(len(buf)/rate+3):
            stream.abort()
            raise TimeoutError()
    if offset<len(buf) or dac is None:
        raise RuntimeError("interrupted")
    end = time.monotonic()
    stats = compare(data,capture,rate) if record else {}
    send(dac=dac, ended=end, outputRate=rate, xruns=errors, **stats)

if __name__ == "__main__":
    try:
        import sounddevice as sd
        if sys.argv[1]=="devices":
            send(devices=outputs(list(sd.query_devices())))
        else:
            play(**json.load(sys.stdin))
    except Exception as exc:
        send(error=type(exc).__name__)
        sys.exit(1)
