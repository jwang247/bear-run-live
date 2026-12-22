"""Offline route checks. All I/O is simulated with synthetic signals."""
from contextlib import nullcontext
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
# Load compiled resampler before patch.dict restores sys.modules.
import soxr

import route


def device(name=route.VIRTUAL, index=3, inputs=2, outputs=2, rate=48000):
    return dict(name=name, index=index, max_input_channels=inputs,
                max_output_channels=outputs, default_samplerate=rate)


class DeviceTests(unittest.TestCase):
    def test_missing_or_ambiguous_output_has_no_default(self):
        speaker = device("Speaker", index=0, inputs=0)
        self.assertEqual(route.choose([speaker], "Speaker", False), (0, 48000))
        for devices, name in (
            ([speaker], ""), ([speaker], None), ([speaker], route.VIRTUAL),
            ([speaker, device(outputs=1)], route.VIRTUAL),
            ([device(), device(index=8)], route.VIRTUAL),
            ([device(), device(index=8, outputs=0)], route.VIRTUAL),
        ):
            with self.subTest(devices=devices, name=name):
                with self.assertRaises(ValueError):
                    route.choose(devices, name, False)

    def test_record_requires_exact_stereo_loopback(self):
        self.assertEqual(route.choose([device(rate=44100)], route.VIRTUAL, True),
                         (3, 44100))
        for candidate in (device("Speaker"), device("BlackHole 16ch"),
                          device(inputs=0), device(inputs=1), device(inputs=4),
                          device(outputs=1), device(outputs=4)):
            with self.subTest(candidate=candidate):
                with self.assertRaises(ValueError):
                    route.choose([candidate], candidate["name"], True)

    def test_change_during_open_cancels_both_routes(self):
        for latest in ([], [device(index=0)], [device(rate=44100)],
                       [device(), device(index=5)]):
            with self.subTest(latest=latest):
                sd = Mock()
                sd.query_devices.side_effect = [[device()], latest]
                with patch.dict(sys.modules, sounddevice=sd, soundfile=Mock()):
                    with self.assertRaises(ValueError):
                        route.play(route.VIRTUAL, "tone", 60, True)
                sd.Stream.assert_not_called()
                sd.OutputStream.assert_not_called()

    def test_failed_open_never_retries_on_default_or_touches_mic(self):
        sd, sf = Mock(), Mock()
        sf.read.return_value = (route.tones(24000), 24000)
        sd.query_devices.return_value = [device("Speaker", index=0, inputs=0),
                                         device("Headphones", index=4, inputs=0)]
        sd.OutputStream.side_effect = OSError("removed")
        with patch.dict(sys.modules, sounddevice=sd, soundfile=sf):
            with self.assertRaises(OSError):
                route.play("Headphones", "simulated.wav", 60, False)
        sd.check_input_settings.assert_not_called()
        sd.Stream.assert_not_called()
        sd.OutputStream.assert_called_once()
        self.assertEqual(sd.OutputStream.call_args.kwargs["device"], 4)

    def test_cannot_send_probe_to_speaker_or_open_its_input(self):
        for capture in (True, False):
            with self.subTest(capture=capture):
                sd = Mock()
                sd.query_devices.return_value = [device("Speaker")]
                with patch.dict(sys.modules, sounddevice=sd, soundfile=Mock()):
                    with self.assertRaises(ValueError):
                        route.play("Speaker", "tone", 60, capture)
                sd.check_input_settings.assert_not_called()
                sd.Stream.assert_not_called()
                sd.OutputStream.assert_not_called()


class FormatTests(unittest.TestCase):
    def test_resampling_preserves_duration_frequency_and_both_channels(self):
        raw = .5 * np.sin(2*np.pi*440*np.arange(6000)/24000)
        for rate in (24000, 44100, 48000):
            with self.subTest(rate=rate):
                samples = route.stereo(raw, 24000, rate, 50)
                self.assertEqual(samples.dtype, np.float32)
                self.assertEqual(samples.shape, (rate//4, 2))
                np.testing.assert_array_equal(samples[:, 0], samples[:, 1])
                spectrum = np.abs(np.fft.rfft(samples[:, 0]))
                self.assertEqual(np.argmax(spectrum) * 4, 440)
                self.assertAlmostEqual(float(np.max(samples)), .25, delta=.005)

    def test_invalid_values_rejected_and_gain_limited(self):
        raw = np.array([-2.0, 2.0])
        for value, gain in ((raw, 0), (raw, 101), (raw[:, None], 75),
                            (np.array([np.nan]), 50), (np.array([np.inf]), 50)):
            with self.subTest(gain=gain, value=value):
                with self.assertRaises(ValueError):
                    route.stereo(value, 24000, 24000, gain)
        self.assertLess(float(np.max(abs(route.stereo(raw, 24000, 24000, 100)))), 1)


class LoopbackTests(unittest.TestCase):
    rate = 16000

    def setUp(self):
        self.sent = route.stereo(route.tones(self.rate), self.rate, self.rate, 80)
        self.margin = self.rate // 3
        self.heard = np.pad(self.sent, ((self.margin, self.margin), (0, 0)))

    def test_matched_probe_with_delay_and_attenuation(self):
        n = self.rate // 5
        self.assertEqual(len(self.sent), n*3)
        self.assertFalse(self.sent[n:2*n].any())
        for start, hz in ((0, 660), (2*n, 990)):
            spectrum = np.abs(np.fft.rfft(self.sent[start:start+n, 0]))
            self.assertEqual(np.argmax(spectrum)*5, hz)
        result = route.compare(self.sent, .35*self.heard, self.rate)
        self.assertTrue(result["ok"])
        self.assertAlmostEqual(result["correlation"], 1., places=3)

    def test_missing_channel_invalid_shape_or_no_signal(self):
        for sample in (self.heard[:, 0], self.heard[:, :1],
                       self.heard[:, :0], self.heard[:0],
                       np.column_stack([self.heard, self.heard[:, 1]]),
                       self.heard * [0., 1.], self.heard * [1., 0.],
                       np.zeros_like(self.heard), self.heard * np.nan):
            with self.subTest(shape=sample.shape):
                self.assertFalse(route.compare(self.sent, sample, self.rate)["ok"])

    def test_invalid_reference_cannot_pass(self):
        for sent in (self.sent[:, 0], self.sent[:0], self.sent * [1., .5],
                     self.sent * np.nan, np.zeros_like(self.sent)):
            with self.subTest(shape=sent.shape):
                self.assertFalse(route.compare(sent, self.heard, self.rate)["ok"])

    def test_truncation_wrong_audio_or_crosstalk(self):
        n = self.margin
        second_missing = self.heard.copy()
        second_missing[n+2*self.rate//5:] = 0
        crosstalk = self.heard.copy()
        crosstalk[n+self.rate//5:n+2*self.rate//5] = self.sent[:self.rate//5]
        extra = self.heard.copy()
        extra[:self.rate//5, 0] = self.sent[:self.rate//5, 0]
        for issue, sample in (
            ("truncated", self.heard[:n]), ("no lead", self.heard[n:]),
            ("no tail", self.heard[:-n]), ("one tone", second_missing),
            ("wrong order", self.heard[::-1]), ("extra audio", extra),
            ("middle overlap", crosstalk),
        ):
            with self.subTest(issue=issue):
                self.assertFalse(route.compare(self.sent, sample, self.rate)["ok"])

    def test_channels_must_arrive_together(self):
        self.heard[:, 1] = np.roll(self.heard[:, 1], self.rate//8)
        self.assertFalse(route.compare(self.sent, self.heard, self.rate)["ok"])

    def test_duplex_stream_uses_only_the_selected_device(self):
        class Finished(Exception):
            pass

        def simulate(**options):
            frame = np.zeros((257, 2), dtype="float32")
            timing = SimpleNamespace(currentTime=0., outputBufferDacTime=.01)
            for _ in range(500):
                previous = frame.copy()
                try:
                    options["callback"](previous, frame, len(frame), timing, False)
                except Finished:
                    options["finished_callback"]()
                    break
            else:
                self.fail("The stream did not stop at the end of the test signal")
            return nullcontext()

        sd = Mock(CallbackStop=Finished)
        sd.query_devices.return_value = [device("Mic", index=0, outputs=0),
                                         device(rate=self.rate)]
        sd.Stream.side_effect = simulate
        with patch.dict(sys.modules, sounddevice=sd, soundfile=Mock()), \
                patch.object(route, "send") as report:
            route.play(route.VIRTUAL, "tone", 60, True)
        sd.OutputStream.assert_not_called()
        sd.Stream.assert_called_once()
        self.assertEqual(sd.Stream.call_args.kwargs["device"], 3)
        self.assertEqual(sd.Stream.call_args.kwargs["channels"], 2)
        self.assertEqual(report.call_args.kwargs["xruns"], 0)
        self.assertTrue(report.call_args.kwargs["ok"])


if __name__ == "__main__":
    unittest.main()
