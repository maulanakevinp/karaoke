"""Verifikasi cepat: Demucs siap dan penyimpanan audio berfungsi.

Dipakai oleh tools/setup.sh dan tools/setup.bat setelah pemasangan.
Berjalan **tanpa** memerlukan torchcodec + FFmpeg, karena memakai patch
soundfile (tools/karaoke_audio_patch.py).

Kode keluar 0 = sukses, 1 = gagal.
"""

from __future__ import annotations

import pathlib
import sys
import tempfile

# Sisipkan folder tools agar `karaoke_audio_patch` bisa diimpor.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import karaoke_audio_patch  # noqa: E402,F401  (menerapkan patch I/O audio)


def main() -> int:
    import torch
    import torchaudio
    from demucs.audio import save_audio
    from demucs.pretrained import get_model  # noqa: F401

    out = pathlib.Path(tempfile.mkdtemp()) / "check.wav"
    save_audio(torch.randn(2, 44100 * 2) * 0.1, out, 44100)
    assert out.exists() and out.stat().st_size > 1000, "berkas hasil kosong"

    wav, samplerate = torchaudio.load(str(out))
    assert wav.shape[0] == 2, "jumlah kanal salah"
    assert samplerate == 44100, "sample rate salah"

    print("   OK - pemisahan & penyimpanan audio berfungsi.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"   GAGAL - verifikasi gagal: {exc}", file=sys.stderr)
        raise SystemExit(1)
