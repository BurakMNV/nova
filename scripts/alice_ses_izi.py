"""Optional, local-only WeSpeaker voice embedding. No audio file is written."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "data" / "wake-speaker" / "wespeaker_en_voxceleb_resnet34_LM.onnx"
REQUIRED = ROOT / "data" / "wake-speaker-required"
DEPS = ROOT / "data" / "wake-python-deps"
if DEPS.is_dir():
    sys.path.insert(0, str(DEPS))


class Speaker:
    def __init__(self):
        import sherpa_onnx
        if not MODEL.is_file():
            raise FileNotFoundError("speaker model")
        config = sherpa_onnx.SpeakerEmbeddingExtractorConfig(
            model=str(MODEL), num_threads=2, provider="cpu")
        self.extractor = sherpa_onnx.SpeakerEmbeddingExtractor(config)

    def embed(self, samples):
        import numpy as np
        samples = np.asarray(samples, dtype=np.float32)
        if len(samples) < 12800 or not np.isfinite(samples).all():
            raise ValueError("short or invalid audio")
        stream = self.extractor.create_stream()
        stream.accept_waveform(sample_rate=16000, waveform=samples)
        stream.input_finished()
        if not self.extractor.is_ready(stream):
            raise ValueError("insufficient audio")
        vector = np.asarray(self.extractor.compute(stream), dtype=np.float32)
        norm = np.linalg.norm(vector)
        if vector.shape != (256,) or not np.isfinite(vector).all() or norm <= 0:
            raise ValueError("invalid voice vector")
        return vector / norm


def wake_allowed(samples, voiced_blocks, speaker=None):
    """Read the opt-in switch for every wake; verifier failures deny that wake."""
    try:
        REQUIRED.stat()
    except FileNotFoundError:
        return True
    except OSError:
        return False
    if voiced_blocks < 25:
        return False
    try:
        import subprocess
        speaker = speaker or Speaker()
        vector = speaker.embed(samples)
        result = subprocess.run(
            ["node", "--import", "tsx", str(ROOT / "scripts" / "alice-ses-eslesme.ts")],
            input=json.dumps(vector.tolist()), text=True, cwd=ROOT,
            capture_output=True, timeout=8,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return result.returncode == 0 and result.stdout.strip() == "match"
    except Exception:
        return False


def enroll():
    import numpy as np
    import sounddevice as sd
    speaker = Speaker()
    embeddings = []
    for i in range(3):
        print(f"Sample {i+1}/3: speak naturally for 5 seconds.", file=sys.stderr, flush=True)
        audio = sd.rec(80000, samplerate=16000, channels=1, dtype="float32")
        sd.wait()
        samples = audio[:, 0]
        if np.count_nonzero(np.abs(samples) > .005) < 8000:
            raise ValueError("insufficient speech")
        embeddings.append(speaker.embed(samples))
    centroid = np.mean(embeddings, axis=0)
    norm = np.linalg.norm(centroid)
    if not norm or not np.isfinite(norm):
        raise ValueError("invalid enrollment")
    print(json.dumps((centroid / norm).tolist()))


def verify():
    import numpy as np
    samples = np.frombuffer(sys.stdin.buffer.read()[44:], dtype="<i2").astype(np.float32) / 32768.
    blocks = (samples[i:i + 320] for i in range(0, len(samples), 320))
    voiced = sum(float(np.sqrt(np.mean(x * x))) > .005 for x in blocks)
    print("match" if wake_allowed(samples, voiced) else "no-match")


if __name__ == "__main__":
    if "--dogrula" in sys.argv:
        verify()
        raise SystemExit(0)
    try:
        enroll()
    except Exception:
        print("Speaker enrollment failed. Check microphone and local model.", file=sys.stderr)
        raise SystemExit(1)
