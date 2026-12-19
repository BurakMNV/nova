import json
import os
import subprocess
import sys
import time
from typing import Any

import numpy as np


def cuda_dll_klasorlerini_ekle() -> None:
    # pip'in nvidia-cublas-cu12 / nvidia-cudnn-cu12 paketleri DLL'leri site-packages/nvidia/*/bin
    # altına koyar; ctranslate2 bunları kendiliğinden bulmaz. Önce projenin yerel kopyasına
    # bakılır: data/cuda-dll/<paket>/.
    if os.name != "nt":
        return
    import site

    adaylar = []
    yerel = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "cuda-dll")
    if os.path.isdir(yerel):
        adaylar += [os.path.join(yerel, ad) for ad in os.listdir(yerel)]
    for kok in [site.getusersitepackages(), *site.getsitepackages()]:
        nvidia = os.path.join(kok, "nvidia")
        if os.path.isdir(nvidia):
            adaylar += [os.path.join(nvidia, ad, "bin") for ad in os.listdir(nvidia)]
    for klasor in adaylar:
        if os.path.isdir(klasor):
            os.add_dll_directory(klasor)
            os.environ["PATH"] = klasor + os.pathsep + os.environ.get("PATH", "")


cuda_dll_klasorlerini_ekle()

from faster_whisper import WhisperModel  # noqa: E402

INITIAL_PROMPT = (
    "Claude, Codex, GPT, Gemini, Antigravity, Nova, orkestra, başkan, şerit, "
    "commit, deploy, panel."
)

NOVA_PROMPT = "Hey Nova, Orkestra. Nova kapan."
CUDA_HATA_ANAHTARLARI = ("cuda", "cublas", "cudnn", "cudart", "nvrtc", "dll")


NOVA_PROMPT_EN = "Hey Nova. Nova, close."
INITIAL_PROMPT_EN = "Claude, Codex, GPT, Gemini, Antigravity, Nova, commit, deploy, panel."


def prompt_sec(komut: Any, dil: str = "tr") -> str:
    if komut in ("nova", "alice"):
        return NOVA_PROMPT_EN if dil == "en" else NOVA_PROMPT
    return INITIAL_PROMPT_EN if dil == "en" else INITIAL_PROMPT


def model_kaynagi() -> str:
    ozel = os.environ.get("ORKESTRA_DIKTE_MODEL", "").strip()
    return ozel or "medium"


def io_utf8_ayarla() -> None:
    for akis in (sys.stdin, sys.stdout, sys.stderr):
        reconfigure = getattr(akis, "reconfigure", None)
        if callable(reconfigure):
            reconfigure(encoding="utf-8")


def yanit_yaz(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def cuda_hatasi_mi(exc: Exception) -> bool:
    metin = str(exc).lower()
    return any(anahtar in metin for anahtar in CUDA_HATA_ANAHTARLARI)


def cpu_model_yukle(neden: str) -> WhisperModel:
    model = WhisperModel(
        model_kaynagi(),
        device="cpu",
        compute_type="int8",
        local_files_only=True,
    )
    sys.stderr.write(f"dikte_isci: cihaz=cpu compute_type=int8 ({neden})\n")
    sys.stderr.flush()
    return model


def model_yukle() -> tuple[WhisperModel, str]:
    try:
        model = WhisperModel(
            model_kaynagi(),
            device="cuda",
            compute_type="float16",
            local_files_only=True,
        )
        sys.stderr.write("dikte_isci: cihaz=cuda compute_type=float16\n")
        sys.stderr.flush()
        return model, "cuda"
    except Exception as exc:
        neden = " ".join(str(exc).split()) or "cuda kullanılamadı"
        return cpu_model_yukle(f"cuda başarısız: {neden}"), "cpu"


def sesi_coz(yol: str) -> "np.ndarray":
    # faster-whisper'ın kendi çözücüsü kurulu PyAV ile uyumsuz (metadata_errors);
    # sesi ffmpeg ile 16 kHz mono float32'ye çözüp dizi olarak veriyoruz.
    cikti = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", yol,
         "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        capture_output=True,
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if cikti.returncode != 0:
        hata = cikti.stderr.decode("utf-8", "replace").strip().splitlines()
        raise RuntimeError("ses çözülemedi: " + (hata[-1] if hata else "ffmpeg hatası"))
    return np.frombuffer(cikti.stdout, dtype=np.float32)


def cevir(model: WhisperModel, yol: str, prompt: str = INITIAL_PROMPT, dil: str = "tr") -> str:
    segments, _info = model.transcribe(
        sesi_coz(yol),
        language=dil,
        vad_filter=True,
        beam_size=5,
        initial_prompt=prompt,
    )
    parcalar = [seg.text for seg in segments if seg.text]
    return " ".join(" ".join(parcalar).split())


def main() -> int:
    io_utf8_ayarla()
    model, cihaz = model_yukle()

    for ham_satir in sys.stdin:
        satir = ham_satir.strip()
        if not satir:
            continue

        istek_id: Any = None
        try:
            veri = json.loads(satir)
            if not isinstance(veri, dict):
                yanit_yaz({"id": None, "hata": "geçersiz istek biçimi"})
                continue

            istek_id = veri.get("id")
            yol = veri.get("yol")
            if not isinstance(yol, str) or not yol.strip():
                yanit_yaz({"id": istek_id, "hata": "ses dosya yolu eksik"})
                continue
            if not os.path.isfile(yol):
                yanit_yaz({"id": istek_id, "hata": "ses dosyası bulunamadı"})
                continue

            # Aynı işçi normal dikte ile kısa Nova komutlarını sırayla işler.
            dil = "en" if veri.get("dil") == "en" else "tr"
            prompt = prompt_sec(veri.get("komut"), dil)
            t0 = time.perf_counter()
            try:
                metin = cevir(model, yol, prompt, dil)
            except Exception as exc:
                if cihaz == "cuda" and cuda_hatasi_mi(exc):
                    neden = " ".join(str(exc).split()) or "cuda çalışma hatası"
                    model = cpu_model_yukle(f"cuda çalışma hatası: {neden}")
                    cihaz = "cpu"
                    t0 = time.perf_counter()
                    metin = cevir(model, yol, prompt, dil)
                else:
                    raise

            sure = round(time.perf_counter() - t0, 3)
            yanit_yaz({"id": istek_id, "metin": metin, "sure": sure})
        except Exception as exc:
            mesaj = " ".join(str(exc).split()) or "çeviri hatası"
            yanit_yaz({"id": istek_id, "hata": mesaj})

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
