"""Offline presenter studio. This process never opens a physical audio input."""
import argparse
import json
import os
import queue
import signal
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from engine import Engine, EXAMPLES, VOICE, Canceled
from route import VIRTUAL

HERE = Path(__file__).resolve().parent
FFMPEG = HERE.parents[1] / ".mac-runtime" / "ffmpeg"
TEMPO = 1.25
ROUTE = [sys.executable, str(HERE / "route.py")]
FILES = {"/": ("index.html","text/html"), "/style.css": ("style.css","text/css"),
         "/app.js": ("app.js","text/javascript")}
TITLE = "Qwen3-TTS · 0.6B Base · 4-bit"
PORT = 8926

class Invalid(Exception):
    pass

def known_profiles():
    import soundfile as sf
    result = {}
    for ref in sorted(VOICE.glob("*/reference.wav"), reverse=True):
        folder = ref.parent
        tr = folder / "reference.txt"
        if (folder.is_symlink() or ref.is_symlink() or tr.is_symlink()
                or not tr.is_file() or tr.stat().st_size > 6000):
            continue
        try:
            info = sf.info(ref)
            if info.channels != 1 or info.samplerate != 24000 or not 1 <= info.duration <= 30:
                continue
        except Exception:
            continue
        samples = folder / "samples"
        clips = {}
        if not samples.is_symlink():
            for key in EXAMPLES:
                for suffix in ("-17", ""):
                    path = samples / (key + suffix + ".wav")
                    if path.is_file() and not path.is_symlink():
                        clips[key] = path
                        break
        label_path = folder / "label.txt"
        label = folder.name
        if label_path.is_file() and not label_path.is_symlink() and label_path.stat().st_size < 180:
            label = label_path.read_text().strip() or label
        result[folder.name] = (ref, tr, clips, dict(id=folder.name, label=label,
                          duration=round(info.duration,2), samples=list(clips)))
    return result

def devices():
    try:
        data = subprocess.check_output(ROUTE + ["devices"], timeout=6, stderr=subprocess.DEVNULL)
        return json.loads(data)["devices"]
    except Exception:
        return []

def companion():
    messages = {
        "missing":"找不到唯一的 BlackHole 2ch，请检查设备列表。",
        "idle":"伴侣当前没有使用麦克风。请在「设置 → 音频」选择 BlackHole 2ch，保持监听关闭。",
        "unknown":"未检测到伴侣音频进程，请先打开直播伴侣预览。",
        "linked":"伴侣正在使用 BlackHole 2ch。请在预览中核对电平和实际声音。",
        "multiple":"伴侣正在使用 BlackHole 2ch，同时有其他输入，请检查是否串音。",
        "other":"伴侣正在使用其他输入，尚未确认 BlackHole 2ch 接入。"
    }
    try:
        key = subprocess.check_output(["/usr/bin/swift",str(HERE/"MateInput.swift")],
                                      stderr=subprocess.DEVNULL,timeout=10,text=True).strip()
    except (OSError,subprocess.SubprocessError):
        key = "unsupported"
    return dict(link=key, message=messages.get(key,"系统暂时无法读取伴侣输入，请在音频设置中核对。"))

def envelope(samples):
    import numpy as np
    if samples.ndim != 1 or not len(samples) or not np.isfinite(samples).all():
        raise Invalid("样音文件无效")
    return [round(min(1.,float(np.max(np.abs(piece)))),3)
            for piece in np.array_split(samples,min(len(samples),128))]

def save_metrics(values):
    # Neither reference text nor input/device names belong in logs.
    safe = {k:v for k,v in values.items() if type(v) in (int,float,bool)}
    try:
        with (VOICE/"metrics.jsonl").open("a",encoding="utf8") as file:
            print(json.dumps(safe,allow_nan=False),file=file)
    except (OSError,ValueError):
        pass

class Studio:
    def __init__(self, scratch):
        self.scratch = scratch
        self.engine = Engine()
        self.lock = threading.RLock()
        self.job = queue.Queue(maxsize=1)
        self.cancel = threading.Event()
        self.player = None
        self.selected = None
        self.busy = self.muted = False
        self.msg = "选择例句试听，或输入自己的新台词"
        self.metrics = {}
        self.wave = []
        self.revision = 0
        self.caption = ""
        self.profiles = known_profiles()

    def state(self):
        with self.lock:
            return dict(busy=self.busy, muted=self.muted, ready=self.selected is not None,
                        status=self.msg, metrics=self.metrics.copy(), wave=self.wave,
                        revision=self.revision, caption=self.caption if self.selected else "")

    def halt(self, muted=None):
        with self.lock:
            if muted is not None:
                self.muted = muted
            if muted is not False:
                self.cancel.set()
                if self.player and self.player.poll() is None:
                    self.player.terminate()
                self.selected = None
                self.wave = []
            self.msg = "已静音 · 已清空待播内容" if self.muted else "已停止 · 请重新载入或合成"
            return self.state()

    def profile(self, req):
        key = req.get("profile")
        if not isinstance(key,str) or key not in self.profiles:
            raise Invalid("请选择本机参考录音")
        return self.profiles[key]

    def dispatch(self, req):
        action = req.get("action")
        if action=="init":
            return dict(profiles=[p[3] for p in self.profiles.values()], examples=EXAMPLES,
                        model=TITLE, virtual=VIRTUAL, devices=devices())
        if action=="companion":
            return companion()
        if action=="devices":
            return dict(devices=devices())
        if action=="state":
            return self.state()
        if action=="transcript":
            return dict(transcript=self.profile(req)[1].read_text(encoding="utf8").strip())
        if action=="stop":
            return self.halt()
        if action=="mute" and type(req.get("muted")) is bool:
            return self.halt(req["muted"])
        with self.lock:
            if self.busy:
                raise Invalid("当前正在处理，请先停止或等它完成")
            if action in ("sample","generate"):
                if self.muted:
                    raise Invalid("请先解除静音")
                ref, tr, clips, _ = self.profile(req)
                if action=="sample":
                    if req.get("key") not in clips:
                        raise Invalid("此例句尚无样音，请先合成")
                    task = (self.load_sample, clips[req["key"]], req["key"])
                    status = "正在载入本机样音"
                    self.caption = "示例 · "+EXAMPLES[req["key"]][0]
                else:
                    text = req.get("text")
                    transcript = req.get("transcript",None)
                    if transcript is None:
                        transcript = tr.read_text(encoding="utf8")
                    if not isinstance(text,str) or not text.strip() or len(text)>100:
                        raise Invalid("请输入 1 至 100 字的新台词")
                    if not isinstance(transcript,str) or not transcript.strip() or len(transcript)>500:
                        raise Invalid("请核对参考录音的逐字稿")
                    line = " ".join(text.split())
                    task = (self.generate,ref,transcript.strip(),line)
                    self.caption = "合成 · "+line
                    status = "正在本机合成，首次需要加载模型"
                self.revision += 1
                self.selected, self.wave, self.metrics = None, [], {}
            elif action in ("tone","play"):
                if self.muted:
                    raise Invalid("请先解除静音")
                device, level = req.get("device"), req.get("level")
                if not isinstance(device,str) or not device or type(level) not in (int,float) or not 0<level<=100:
                    raise Invalid("请选择设备，并将音量设为 1 到 100")
                record = action=="tone" or req.get("record", False)
                if type(record) is not bool or (record and device!=VIRTUAL):
                    raise Invalid("回录只支持 BlackHole 2ch")
                path = "tone" if action=="tone" else self.selected
                if not path:
                    raise Invalid("没有可播放的样音")
                if action=="play" and req.get("revision",self.revision)!=self.revision:
                    raise Invalid("样音已切换，请核对后再播放")
                task = (self.play,str(path),device,level,record)
                for k in ("playDelay","ended","outputRate","xruns","correlation","ok"):
                    self.metrics.pop(k,None)
                status = "正在测试双音回录" if action=="tone" else ("正在回录样音" if record else "正在播放")
            else:
                raise Invalid("不支持的操作")
            self.busy = True
            self.cancel.clear()
            self.msg = status
            self.job.put_nowait(task)
            return self.state()

    def load_sample(self,path,key):
        import soundfile as sf
        info = sf.info(path)
        if info.duration>60 or info.channels!=1:
            raise Invalid("样音格式无效")
        samples, rate = sf.read(path,dtype="float32")
        return self.prepare(samples,rate,dict(chars=len(EXAMPLES[key][1])),
                            "已载入 · "+EXAMPLES[key][0])

    def generate(self,ref,transcript,line):
        start = time.monotonic()
        def update(**data):
            with self.lock:
                if not self.cancel.is_set():
                    # The model reports source duration. Publish only the final playback length.
                    data.pop("seconds",None)
                    self.metrics.update(data)
                    self.metrics["chars"] = len(line)
                    if "first" in data:
                        self.msg = "已生成第一段声音，正在合成整句"
        seed = 17 if line in (EXAMPLES["half"][1], EXAMPLES["one"][1]) else 42
        pcm,rate,meta = self.engine.synth(ref,transcript,line,update,self.cancel.is_set,seed)
        result = self.prepare(pcm,rate,meta,"合成完成 · 选择设备后播放")
        meta["total"] = round(time.monotonic()-start,3)
        return result

    def prepare(self,pcm,rate,meta,status):
        # Convert the original once. Playback and loopback reuse the same private WAV.
        import numpy as np
        import soundfile as sf
        if self.cancel.is_set():
            raise Canceled()
        if (pcm.ndim!=1 or not 8000<=rate<=192000 or not 0<len(pcm)<=60*rate
                or not np.isfinite(pcm).all()):
            raise Invalid("样音格式无效")
        try:
            output = subprocess.run(
                [str(FFMPEG),"-nostdin","-v","error","-f","f32le","-ar",str(rate),
                 "-ac","1","-i","pipe:0","-af",f"atempo={TEMPO}","-f","s16le","pipe:1"],
                input=pcm.astype("<f4",copy=False).tobytes(),stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,check=True,timeout=10).stdout
        except (OSError,subprocess.SubprocessError) as exc:
            raise Invalid("保音高变速失败，请运行「检查环境」核对本机 FFmpeg") from exc
        if self.cancel.is_set():
            raise Canceled()
        if not output or len(output)%2:
            raise Invalid("保音高变速没有产生有效样音")
        samples = np.frombuffer(output,dtype="<i2")
        path = self.scratch/"latest.wav"
        sf.write(path,samples,rate,subtype="PCM_16")
        meta.update(rate=rate,tempo=TEMPO,seconds=round(len(samples)/rate,3))
        return status,meta,path,envelope(samples.astype("float32")/32768)

    def play(self,path,device,level,record):
        start = time.monotonic()
        command = json.dumps(dict(path=path,name=device,level=level,record=record)).encode()
        with self.lock:
            if self.cancel.is_set():
                raise Canceled()
            proc = subprocess.Popen(ROUTE+["play"],stdin=subprocess.PIPE,
                                    stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
            self.player = proc
        try:
            output,_ = proc.communicate(command,timeout=80)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            raise Invalid("设备未响应，已停止")
        finally:
            with self.lock:
                self.player = None
        if self.cancel.is_set():
            raise Canceled()
        if proc.returncode != 0:
            raise Invalid("设备不可用或未获授权，已停止。请刷新设备列表")
        m = json.loads(output)
        m["playDelay"] = round(m.pop("dac")-start,3)
        m["ended"] = round(m["ended"]-start,3)
        status = "播放结束"
        if record:
            mode = "双音" if path=="tone" else "样音"
            status = mode+("回录通过" if m["ok"] else "回录未通过，请检查权限和其他音源")
        if m["xruns"]:
            status = "声音有中断，请检查设备负载后重试"
        return status,m,None,None

    def run(self):
        while True:
            try:
                task = self.job.get(timeout=900)
            except queue.Empty:
                # Release idle model memory on its owner thread.
                if self.engine.model is not None:
                    self.engine = Engine()
                    import gc
                    import mlx.core as mx
                    gc.collect()
                    mx.clear_cache()
                continue
            if task is None:
                return
            fn,*args = task
            epoch = time.time()
            try:
                if self.cancel.is_set():
                    raise Canceled()
                status,meta,path,wave = fn(*args)
                with self.lock:
                    if not self.cancel.is_set():
                        self.msg = status
                        self.metrics.update(meta)
                        if path:
                            self.selected,self.wave = path,wave
                        save_metrics(dict(start=epoch,**meta))
            except Canceled:
                pass
            except Exception as e:
                with self.lock:
                    if not self.cancel.is_set():
                        self.msg = str(e) if isinstance(e,Invalid) else "处理失败，请检查模型或录音 · "+type(e).__name__
                        if fn==self.play:
                            self.selected, self.wave = None, []
                        if fn==self.generate:
                            self.engine = Engine()
            finally:
                with self.lock:
                    self.busy = False
                del task, args

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def respond(self,data,status=200,mime="application/json"):
        if not isinstance(data,bytes):
            data = json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type",mime+"; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host or self.path not in FILES:
            return self.respond({},404)
        name,kind = FILES[self.path]
        self.respond((HERE/name).read_bytes(),mime=kind)

    def do_POST(self):
        if (self.path!="/api" or self.headers.get("Host")!=self.server.host or
            self.headers.get("Origin")!="http://"+self.server.host or
            self.headers.get("X-Studio")!="1" or self.headers.get_content_type()!="application/json"):
            return self.respond({},403)
        try:
            length = int(self.headers.get("Content-Length","0"))
            if not 1<=length<=8192:
                raise ValueError()
            req = json.loads(self.rfile.read(length))
            if not isinstance(req,dict):
                raise ValueError()
            data = self.server.studio.dispatch(req)
        except Invalid as e:
            return self.respond(dict(error=str(e)),400)
        except Exception:
            return self.respond(dict(error="请求无效或文件不可用"),400)
        self.respond(data)

def serve(port=PORT,open_page=False):
    os.umask(0o077)
    VOICE.mkdir(mode=0o700,parents=True,exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1",port),Handler) as http:
        with tempfile.TemporaryDirectory(dir=VOICE,prefix=".studio-") as temp:
            studio = Studio(Path(temp))
            http.studio = studio
            http.host = f"127.0.0.1:{http.server_port}"
            signal.signal(signal.SIGTERM,lambda *_: signal.raise_signal(signal.SIGINT))
            threading.Thread(target=http.serve_forever,daemon=True).start()
            url = "http://"+http.host+"/"
            print(url,flush=True)
            if open_page:
                subprocess.Popen(["/usr/bin/open",url])
            try:
                studio.run()
            except KeyboardInterrupt:
                pass
            finally:
                studio.halt()
                http.shutdown()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=PORT)
    parser.add_argument("--open",action="store_true")
    args=parser.parse_args()
    serve(args.port,args.open)
