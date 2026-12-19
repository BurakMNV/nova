"""Local-only idle wake recognition. Audio is neither saved nor sent."""
import argparse
import json
import os
import queue
import re
import sys
from collections import deque
from pathlib import Path
from threading import Event, Thread
from alice_ses_izi import wake_allowed

ROOT = Path(__file__).resolve().parent.parent
DEPS = ROOT / "data" / "wake-python-deps"
MODEL = ROOT / "data" / "wake-model"
if DEPS.is_dir():
    sys.path.insert(0, str(DEPS))


def emit(state):
    print(json.dumps({"state": state}), flush=True)


WAKE_PATTERN = re.compile(r"(hey|hay|hei|hi|ey|hey there|he|hen|hai|ai|ay|e) ?n{1,2}(ova|ava|oha|oah|ovah|owa|ove|uva|oa|uova|oba)")


def is_wake(text):
    # Accept the wake phrase by itself, not a quote or a command in a sentence.
    words = " ".join(re.findall(r"\w+", text.casefold().replace("ı", "i")))
    return bool(WAKE_PATTERN.fullmatch(words))


def wake_candidate(samples, voiced_blocks, decode, np):
    # 20 ms blocks: keep normal speech unchanged. A fast phrase can have
    # only 80 ms above threshold and still contain both words in the pre-roll.
    if voiced_blocks < 4:
        return False
    if decode(samples):
        return True
    if voiced_blocks > 32 or len(samples) > 20_800:
        return False
    # One bounded retry with more time between phonemes. No keyword prompt;
    # the same strict phrase and confidence checks apply to both decodes.
    x = np.arange(len(samples))
    slower = np.interp(np.arange(0, len(samples), .76), x, samples).astype(np.float32)
    return decode(slower)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--self-test", type=Path)
    args.add_argument("--wake-word", choices=("nova",), default="nova")
    opt = args.parse_args()
    try:
        try:
            import numpy as np
            from faster_whisper import WhisperModel
        except ImportError:
            emit("dependency-missing")
            return 1
        if not (MODEL / "model.bin").is_file() or not (MODEL / "tokenizer.json").is_file():
            emit("model-missing")
            return 1
        emit("warming")
        model = WhisperModel(str(MODEL), device="cpu", compute_type="int8", cpu_threads=2, num_workers=1, local_files_only=True)
        next_decode = dict(language="en", beam_size=2, temperature=0, condition_on_previous_text=False,
                           vad_filter=False, word_timestamps=False, without_timestamps=True, max_new_tokens=12)

        def tanir(samples):
            # No initial prompt: avoid teaching the recognizer to hallucinate the phrase from noise.
            segments, _ = model.transcribe(samples, **next_decode)
            parts = [s.text.strip() for s in segments if s.no_speech_prob < .8 and s.avg_logprob > -1.15]
            return is_wake(" ".join(parts))

        if opt.self_test:
            import subprocess
            pcm = subprocess.check_output(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(opt.self_test),
                                            "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            samples = np.frombuffer(pcm, dtype=np.float32)
            blocks = (samples[i:i + 320] for i in range(0, len(samples), 320))
            voiced = sum(float(np.sqrt(np.mean(x*x))) > .005 for x in blocks)
            if wake_candidate(samples, voiced, tanir, np) and wake_allowed(samples, voiced):
                emit("wake")
                return 0
            emit("no-wake")
            return 2

        try:
            import sounddevice as sd
        except ImportError:
            emit("dependency-missing")
            return 1
        stop = Event()
        Thread(target=lambda: (sys.stdin.read(1), stop.set()), daemon=True).start()
        frames = queue.Queue(maxsize=130)
        def mic(indata, frame_count, timing, status):  # PortAudio thread, no blocking or disk I/O
            try:
                frames.put_nowait(bytes(indata))
            except queue.Full:
                pass
        pre = deque(maxlen=12)
        speech = []
        quiet = voiced = 0
        floor = .0025
        with sd.RawInputStream(samplerate=16000, blocksize=320, channels=1, dtype="int16", callback=mic) as stream:
            emit("listening")
            empty = 0
            while not stop.is_set():
                try:
                    block = frames.get(timeout=.20)
                    empty = 0
                except queue.Empty:
                    empty += 1
                    if not stream.active or empty >= 25:
                        emit("capture-unavailable")
                        return 1
                    continue
                x = np.frombuffer(block, dtype="<i2").astype(np.float32) / 32768.
                rms = float(np.sqrt(np.mean(x*x)))
                threshold = min(.034, max(.005, floor*2.5))
                active = rms > threshold
                if not speech and not active:
                    floor = .95*floor + .05*min(rms, threshold)
                    pre.append(x)
                    continue
                if not speech:
                    speech = list(pre)
                    pre.clear()
                speech.append(x)
                if active:
                    voiced += 1
                    quiet = 0
                else:
                    quiet += 1
                if quiet < 17 and len(speech) < 135:
                    continue
                samples = np.concatenate(speech)
                count = voiced
                speech, quiet, voiced = [], 0, 0
                if wake_candidate(samples, count, tanir, np):
                    if wake_allowed(samples, count):
                        emit("wake")
                        return 0
                    emit("speaker-rejected")
                    # Discard buffered audio accumulated while matching.
                    while not frames.empty():
                        try:
                            frames.get_nowait()
                        except queue.Empty:
                            break
                    pre.clear()
        return 0
    except Exception:
        # No recognizer transcript, audio path, device name or credentials are logged.
        emit("capture-unavailable")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
