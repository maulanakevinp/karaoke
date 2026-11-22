"""Jalankan Demucs dengan patch I/O audio (soundfile) yang aktif.

Dipakai oleh server (server/app.py) sebagai pengganti `python -m demucs`, supaya
Demucs bisa membaca/menyimpan audio tanpa memerlukan torchcodec + FFmpeg.

Semua argumen diteruskan apa adanya ke Demucs, mis.:
    python tools/demucs_runner.py --two-stems=vocals -n htdemucs -o out lagu.mp3
"""

from __future__ import annotations

import runpy
import sys

import karaoke_audio_patch  # noqa: F401  (efek samping: menerapkan patch)

if __name__ == "__main__":
    program = sys.argv[1:] or []
    sys.argv = ["demucs", *program]
    runpy.run_module("demucs", run_name="__main__")
