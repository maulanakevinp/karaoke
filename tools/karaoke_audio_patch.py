"""Karaoke Studio — patch I/O audio agar Demucs tidak butuh torchcodec/FFmpeg.

Latar belakang
--------------
`torchaudio` versi baru (2.9+) memakai **torchcodec** untuk `load()`/`save()`.
Sayangnya torchcodec di Windows memerlukan pustaka bersama FFmpeg
(`avcodec-*.dll`, dst.) yang sering **tidak ada** — akibatnya muncul error:

    OSError: Could not load this library:
    ...\\torchcodec\\libtorchcodec_core4.dll

Modul ini mengganti `torchaudio.load` / `torchaudio.save` dengan **soundfile**,
yang sudah membawa libsndfile di dalam wheel-nya sendiri sehingga **tidak butuh
instalasi tambahan di sistem**.

Format yang didukung libsndfile: WAV, FLAC, OGG, AIFF, dan MP3 (libsndfile ≥ 1.1).
Untuk MP4/M4A, ekstrak dulu ke WAV dengan ffmpeg (lihat README).

Diimpor otomatis oleh `tools/demucs_runner.py` sebelum Demucs dijalankan.
Bisa dinonaktifkan dengan `KARAOKE_AUDIO_PATCH=0`.
"""

from __future__ import annotations

import os

if os.environ.get("KARAOKE_AUDIO_PATCH", "1") != "0":
    try:
        import numpy as np
        import soundfile as sf
        import torch
        import torchaudio
    except Exception:  # pragma: no cover - kalau gagal, biarkan apa adanya
        pass
    else:

        def _load(uri, frame_offset=0, num_frames=-1, normalize=True,
                  channels_first=True, **kwargs):
            """Pengganti torchaudio.load memakai soundfile.

            Mengembalikan (tensor[kanal, waktu], sample_rate) seperti torchaudio.
            """
            start = int(frame_offset or 0)
            frames = -1 if not num_frames or int(num_frames) < 0 else int(num_frames)
            data, sample_rate = sf.read(
                str(uri), dtype="float32", always_2d=True,
                start=start, frames=frames,
            )
            tensor = torch.from_numpy(np.ascontiguousarray(data))
            if channels_first and tensor.dim() == 2:
                tensor = tensor.transpose(0, 1)
            return tensor, sample_rate

        def _save(uri, src, sample_rate, channels_first=True,
                  bits_per_sample=None, encoding=None, **kwargs):
            """Pengganti torchaudio.save memakai soundfile."""
            array = src.detach().cpu().numpy()
            if channels_first and array.ndim == 2:
                array = array.T
            try:
                bits = int(bits_per_sample) if bits_per_sample else 16
            except (TypeError, ValueError):
                bits = 16
            if encoding == "PCM_F" or bits == 32:
                subtype = "FLOAT"
            elif bits == 24:
                subtype = "PCM_24"
            elif bits == 8:
                subtype = "PCM_U8"
            else:
                subtype = "PCM_16"
            sf.write(
                str(uri), np.ascontiguousarray(array),
                int(sample_rate), subtype=subtype,
            )

        torchaudio.load = _load
        torchaudio.save = _save
