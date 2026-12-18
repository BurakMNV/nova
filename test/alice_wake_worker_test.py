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
