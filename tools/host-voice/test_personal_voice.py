"""Offline checks with an in-memory tone in place of a private MLX model."""
import base64
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
import wave

import numpy as np
import personal_voice as voice


class PersonalVoiceTest(unittest.TestCase):
    def test_retime_once_and_normalize_numbers(self):
        model = Mock()
        tone = np.sin(2*np.pi*330*np.arange(2*44100)/44100)*.3
        model.synth.return_value = (tone, 44100, {})
        packet = {"text": "小禾，第12圈啦！", "ms": 9000}
        data = voice.generate(model, ("offline.wav", "模拟"), packet)
        self.assertEqual(model.synth.call_args.args, ("offline.wav", "模拟", "小禾，第十二圈啦！"))
        raw = base64.b64decode(data)
        with wave.open(io.BytesIO(raw)) as out:
            self.assertEqual((out.getnchannels(), out.getsampwidth(), out.getframerate()), (1, 2, 24000))
            count = out.getnframes()
            self.assertEqual(len(raw), 44 + count*2)
            self.assertAlmostEqual(count/24000, 1.6, delta=.045)
            pcm = np.frombuffer(out.readframes(count), "<i2")
            peak = np.argmax(abs(np.fft.rfft(pcm)))*24000/count
            self.assertAlmostEqual(peak, 330, delta=1)

    def test_invalid_request_rejected_before_model(self):
        model = Mock()
        for text in ["欢迎\n关机", "12345", "欢迎12345", "小禾，/音色", "好"*49]:
            with self.assertRaises(ValueError):
                voice.generate(model, (), {"text": text, "ms": 9000})
        for bad in [{"ms": -2}, {"ms": True}, {"ms": 9001}, {"profile": "another"}]:
            with self.assertRaises(ValueError):
                voice.generate(model, (), {"text": "欢迎。", "ms": 1, **bad})
        model.synth.assert_not_called()

    def test_voice_selection_cannot_escape_profile(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(voice, "VOICE", Path(temp)):
            folder = Path(temp)/"20000101-0000"
            folder.mkdir()
            audio = folder/"reference.wav"
            audio.touch()
            source = folder/"reference.txt"
            source.write_text("  模拟 ", encoding="utf8")
            self.assertEqual(voice.configured_voice(folder.name), (audio, "模拟"))
            with self.assertRaises(ValueError):
                voice.configured_voice("../"+folder.name)
            source.unlink()
            source.symlink_to(audio)
            with self.assertRaises(ValueError):
                voice.configured_voice(folder.name)

    def test_timeout_and_silence_never_publish(self):
        with self.assertRaises(ValueError):
            voice.encode_wave(np.zeros(24000), 24000)
        model = Mock()
        model.synth.return_value = (np.empty(0), 24000, {})
        with patch.object(voice.time, "monotonic", side_effect=[0., 3.]):
            with self.assertRaises(voice.Canceled):
                voice.generate(model, (), {"text": "出发啦。", "ms": 2000})


if __name__ == "__main__":
    unittest.main()
