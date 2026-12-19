"""Run with python -m unittest discover -s test -p alice_wake_worker_test.py."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from alice_uyandirma_isci import is_wake, wake_candidate


class WakeWorkerTest(unittest.TestCase):
    def test_short_phrase_can_retry_without_relaxing_phrase_matching(self):
        samples = np.zeros(8000, dtype=np.float32)
        lengths = []

        def decode(audio):
            lengths.append(len(audio))
            return is_wake("Hey Nova" if len(audio) > len(samples) else "Hey, Nora?")

        self.assertTrue(wake_candidate(samples, 4, decode, np))
        self.assertEqual(lengths[0], len(samples))
        self.assertGreater(lengths[1], len(samples))

    def test_short_noise_and_long_speech_do_not_get_retried(self):
        samples = np.zeros(8000, dtype=np.float32)
        calls = []

        def decode(audio):
            calls.append(len(audio))
            return is_wake("Today I said Hey Nova.")

        self.assertFalse(wake_candidate(samples, 3, decode, np))
        self.assertEqual(calls, [])
        self.assertFalse(wake_candidate(samples, 33, decode, np))
        self.assertEqual(calls, [len(samples)])
        self.assertFalse(wake_candidate(samples, 4, decode, np))
        self.assertEqual(len(calls), 3)

    def test_nova_wake_word_matches_only_standalone_hey_nova(self):
        for text in ("Hey Nova", "hey, nova!", "Hey Noah", "Hey Nowa", "Henova", "Hennova", "Ainova"):
            with self.subTest(text=text):
                self.assertTrue(is_wake(text))
        for text in ("Hey there", "Nova projesi", "Today I said Hey Nova.", "Nova", "Hey Nova aç"):
            with self.subTest(text=text):
                self.assertFalse(is_wake(text))

class SpeakerFilterTest(unittest.TestCase):
    def test_optional_filter_fails_closed_and_does_not_call_model_when_off(self):
        from tempfile import TemporaryDirectory
        from unittest.mock import Mock, patch
        from alice_ses_izi import wake_allowed
        import subprocess
        with TemporaryDirectory() as folder:
            marker = Path(folder) / "required"
            speaker = Mock()
            speaker.embed.return_value = np.ones(256)
            samples = np.zeros(16000, dtype=np.float32)
            with patch("alice_ses_izi.REQUIRED", marker):
                self.assertTrue(wake_allowed(samples, 30, speaker))
                with patch.object(Path, "stat", side_effect=PermissionError):
                    self.assertFalse(wake_allowed(samples, 30, speaker))
                speaker.embed.assert_not_called()
                marker.touch()
                self.assertFalse(wake_allowed(samples, 10, speaker))
                speaker.embed.assert_not_called()
                with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, "match", "")):
                    self.assertTrue(wake_allowed(samples, 30, speaker))
                with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, "no-match", "")):
                    self.assertFalse(wake_allowed(samples, 30, speaker))
                with patch("subprocess.run", side_effect=OSError):
                    self.assertFalse(wake_allowed(samples, 30, speaker))
