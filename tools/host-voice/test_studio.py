"""Offline studio state tests. Uses a simulated voice and mock audio routes."""
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import soundfile as sf
import studio

class StudioTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        ref = folder/"demo"
        clips = ref/"samples"
        clips.mkdir(parents=True)
        self.ref = ref
        for path,hz in [(ref/"reference.wav",220),(clips/"one.wav",440),
                        (clips/"half.wav",330),(clips/"half-17.wav",660)]:
            sf.write(path,self.tone(hz),24000)
        (ref/"reference.txt").write_text("模拟样例")
        self.enterContext(patch.object(studio,"VOICE",folder))
        self.st = studio.Studio(folder)
        self.runThread = threading.Thread(target=self.st.run,daemon=True)
        self.runThread.start()

    def tearDown(self):
        self.st.halt()
        self.st.job.put(None,timeout=2)
        self.runThread.join(timeout=2)
        self.assertFalse(self.runThread.is_alive())

    def act(self,action,**kw):
        return self.st.dispatch(dict(action=action,profile="demo",**kw))

    def wait(self):
        for _ in range(150):
            if not self.st.state()['busy']:
                return self.st.state()
            time.sleep(.01)
        self.fail("worker blocked")

    @staticmethod
    def tone(hz,rate=24000):
        return np.sin(2*np.pi*hz*np.arange(rate*5)/rate)*.25

    def check_tempo(self,hz,rate=24000):
        state = self.wait()
        self.assertTrue(state["ready"],state["status"])
        self.assertEqual(self.st.selected.parent,self.st.scratch)
        raw,sr = sf.read(self.st.selected,dtype="float32")
        self.assertEqual(sr,rate)
        self.assertAlmostEqual(len(raw)/sr,4.,delta=.05)
        peak = np.argmax(np.abs(np.fft.rfft(raw)))*sr/len(raw)
        self.assertAlmostEqual(peak,hz,delta=1.)
        self.assertEqual(state["metrics"]["seconds"],round(len(raw)/sr,3))
        self.assertEqual(state["metrics"]["tempo"],1.25)
        self.assertEqual(state["wave"],studio.envelope(raw))

    def test_samples_use_originals_once_including_preferred_and_fallback_files(self):
        sources = {p:p.read_bytes() for p in self.ref.rglob("*.wav")}
        for key,hz in (("half",660),("one",440),("one",440)):
            with self.subTest(key=key):
                self.act("sample",key=key)
                self.check_tempo(hz)
        for path,original in sources.items():
            self.assertEqual(path.read_bytes(),original)

    def test_generated_audio_uses_native_rate_and_replay_does_not_speed_up_again(self):
        original = (self.ref/"reference.wav").read_bytes()
        with patch.object(self.st.engine,"synth",return_value=(self.tone(440,44100),44100,{"seconds":5})):
            self.act("generate",text="模拟")
            self.check_tempo(440,44100)
        self.assertEqual((self.ref/"reference.wav").read_bytes(),original)
        with patch.object(self.st,"play",return_value=("OK",{},None,None)) as player, \
                patch.object(studio.subprocess,"run") as convert:
            for _ in range(2):
                self.act("play",device="Mock",level=40)
                self.check_tempo(440,44100)
                player.assert_called_with(str(self.st.selected),"Mock",40,False)
            self.act("tone",device=studio.VIRTUAL,level=40)
            self.wait()
            player.assert_called_with("tone",studio.VIRTUAL,40,True)
            convert.assert_not_called()

    def test_missing_converter_never_plays_old_or_original_speed_audio(self):
        self.act("sample",key="one")
        self.check_tempo(440)
        with patch.object(studio,"FFMPEG",self.st.scratch/"missing"):
            self.act("sample",key="half")
            state = self.wait()
            self.assertFalse(state["ready"])
            self.assertIn("FFmpeg",state["status"])
            with self.assertRaises(studio.Invalid):
                self.act("play",device="Mock",level=40)

    def test_profile_and_clip_allowlist(self):
        self.assertEqual(self.act("transcript")["transcript"],"模拟样例")
        with self.assertRaises(studio.Invalid):
            self.st.dispatch(dict(action="transcript",profile="../"))
        with self.assertRaises(studio.Invalid):
            self.act("sample",key="../secret")
        with self.assertRaises(studio.Invalid):
            self.act("generate",text="。" * 101)

    def test_playback_uses_single_target(self):
        with self.assertRaises(studio.Invalid):
            self.act("tone",device="Speaker",level=50)
        self.act("sample",key="one")
        self.assertTrue(self.wait()["ready"])
        with self.assertRaises(studio.Invalid):
            self.act("play",device="Speaker",record=True,level=40)
        with self.assertRaises(studio.Invalid):
            self.act("play",device="",level=50)

    def test_mute_and_stop_do_not_replay(self):
        self.act("sample",key="one")
        self.assertTrue(self.wait()["ready"])
        self.act("mute",muted=True)
        self.assertFalse(self.act("mute",muted=False)["ready"])
        with self.assertRaises(studio.Invalid):
            self.act("play",device="Speaker",level=20)
        self.act("sample",key="one")
        self.wait()
        self.assertFalse(self.act("stop")["ready"])

    def test_aborted_generation_never_appears(self):
        gate = threading.Event()
        def slow(*args,**kwargs):
            gate.wait(timeout=1)
            return np.zeros(2400),24000,{}
        with patch.object(self.st.engine,"synth",side_effect=slow):
            self.act("generate",text="模拟")
            with self.assertRaises(studio.Invalid):
                self.act("sample",key="one")
            self.act("stop")
            gate.set()
            self.assertFalse(self.wait()["ready"])

    def test_engine_failure_keeps_output_silent(self):
        with patch.object(self.st.engine,"synth",side_effect=RuntimeError("private")):
            self.act("generate",text="模拟")
            state=self.wait()
            self.assertFalse(state["ready"])
            self.assertNotIn("private",state["status"])

    def test_missing_device_discards_sample(self):
        self.act("sample",key="one")
        self.wait()
        with patch.object(studio.subprocess,"Popen",side_effect=OSError()):
            self.act("play",device="Unavailable",level=40)
            self.assertFalse(self.wait()["ready"])

if __name__ == "__main__":
    unittest.main()
