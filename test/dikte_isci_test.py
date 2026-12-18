"""Run with python -m unittest discover -s test -p dikte_isci_test.py."""
import sys
import types
import unittest
from pathlib import Path

# faster_whisper kurulu olmayan ortamlarda bile saf prompt seçimini test edebilmek için yedek modül.
if "faster_whisper" not in sys.modules:
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        sahte = types.ModuleType("faster_whisper")
        sahte.WhisperModel = object
        sys.modules["faster_whisper"] = sahte

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from dikte_isci import INITIAL_PROMPT, NOVA_PROMPT, prompt_sec


class DikteIsciPromptTest(unittest.TestCase):
    def test_prompt_secimi_nova_ve_varsayilan(self):
        self.assertEqual(prompt_sec("nova"), NOVA_PROMPT)
        self.assertIn("Hey Nova", NOVA_PROMPT)
        self.assertIn("Nova kapan", NOVA_PROMPT)
        self.assertEqual(prompt_sec(None), INITIAL_PROMPT)
        self.assertEqual(prompt_sec(""), INITIAL_PROMPT)
        self.assertEqual(prompt_sec("baska"), INITIAL_PROMPT)


if __name__ == "__main__":
    unittest.main()
