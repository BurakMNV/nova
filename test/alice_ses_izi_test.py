"""Run with python -m unittest discover -s test -p alice_ses_izi_test.py."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))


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
                # Ayar kapalıyken sunucu (sesIziUygunMu) buraya hiç gelmez; dosya yoksa doğrulama kapalı kalır.
                self.assertFalse(wake_allowed(samples, 30, speaker))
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
