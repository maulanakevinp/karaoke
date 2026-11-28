#!/usr/bin/env python3
"""
Generator lirik sinkron (timestamped) untuk Karaoke Studio.

Urutan strategi:
  1. Cari lirik sinkron resmi (.lrc) di LRCLIB berdasarkan judul lagu & durasi.
  2. Jika tidak ditemukan (atau offline), lakukan transkripsi AI pada stem vokal
     (vocals.wav) menggunakan faster-whisper sebagai fallback.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import subprocess
import threading
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np

DEFAULT_MODEL = os.environ.get("WHISPER_MODEL", "small")
LRCLIB_SEARCH_URL = "https://lrclib.net/api/search"
USER_AGENT = "KaraokeStudio/1.0 (https://github.com/karaoke-studio)"

_MODEL = None
_MODEL_LOCK = threading.Lock()

_LRC_TAG_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
_NOISE_BRACKETS_RE = re.compile(
    r"[\(\[][^\)\]]*(?:official|lyric|video|audio|mv|hd|4k|live|remix|cover|karaoke|ver\.?|version|visualizer)[^\)\]]*[\)\]]",
    re.IGNORECASE,
)


def lyrics_available() -> bool:
    """Cek apakah generator lirik siap dipakai (LRCLIB atau faster-whisper)."""
    return True


def whisper_available() -> bool:
    """Cek apakah paket faster-whisper tersedia di environment Python."""
    return importlib.util.find_spec("faster_whisper") is not None


def _get_audio_duration(audio_path: Path | None) -> float | None:
    """Ambil durasi audio dalam detik tanpa men-decode seluruh file."""
    if not audio_path or not audio_path.exists():
        return None
    try:
        import soundfile as sf

        return float(sf.info(str(audio_path)).duration)
    except Exception:
        return None


def _clean_title(raw_title: str) -> tuple[str, str | None, str | None]:
    """Bersihkan judul dari embel-embel YouTube dan pecah artist/track jika ada."""
    cleaned = _NOISE_BRACKETS_RE.sub("", raw_title or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -–_|")
    if not cleaned:
        cleaned = (raw_title or "").strip()

    if " - " in cleaned:
        artist, track = cleaned.split(" - ", 1)
        return cleaned, artist.strip() or None, track.strip() or None
    if " – " in cleaned:
        artist, track = cleaned.split(" – ", 1)
        return cleaned, artist.strip() or None, track.strip() or None
    return cleaned, None, None


def parse_lrc(lrc_text: str, total_duration: float | None = None) -> list[dict]:
    """Parse format LRC standar ([mm:ss.xx] teks) menjadi daftar baris dengan start/end."""
    events: list[tuple[float, str]] = []
    for raw_line in (lrc_text or "").splitlines():
        tags = list(_LRC_TAG_RE.finditer(raw_line))
        if not tags:
            continue
        text = _LRC_TAG_RE.sub("", raw_line).strip()
        for m in tags:
            mins = int(m.group(1))
            secs = int(m.group(2))
            frac_str = m.group(3) or "0"
            if len(frac_str) == 1:
                frac = int(frac_str) / 10.0
            elif len(frac_str) == 2:
                frac = int(frac_str) / 100.0
            else:
                frac = int(frac_str) / 1000.0
            ts = round(mins * 60.0 + secs + frac, 3)
            events.append((ts, text))

    events.sort(key=lambda item: item[0])

    lines: list[dict] = []
    for i, (start, text) in enumerate(events):
        if not text:
            # Baris kosong di LRC menandai jeda/akhir baris sebelumnya.
            continue
        if i + 1 < len(events):
            next_ts = events[i + 1][0]
            end = max(start + 0.4, round(next_ts - 0.05, 3))
        else:
            end = round(start + 5.0, 3)
            if total_duration and total_duration > start:
                end = min(end, round(total_duration, 3))
        lines.append({
            "start": start,
            "end": end,
            "text": text,
            "words": [],
        })
    return lines


def _lrclib_query(params: dict[str, str], timeout: float = 8.0) -> list[dict]:
    url = LRCLIB_SEARCH_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data if isinstance(data, list) else []


def fetch_lrclib_lyrics(
    title: str,
    audio_path: Path | None = None,
    duration: float | None = None,
) -> dict | None:
    """Cari lirik sinkron (.lrc) di LRCLIB berdasarkan judul & durasi lagu."""
    cleaned, artist, track = _clean_title(title)
    if not cleaned:
        return None

    if duration is None:
        duration = _get_audio_duration(audio_path)

    queries: list[dict[str, str]] = [{"q": cleaned}]
    if artist and track:
        queries.append({"track_name": track, "artist_name": artist})
    if track and track != cleaned:
        queries.append({"q": track})

    candidates: list[dict] = []
    seen_ids: set[int] = set()
    for q in queries:
        try:
            results = _lrclib_query(q)
        except Exception:
            continue
        for item in results:
            if not item.get("syncedLyrics"):
                continue
            item_id = item.get("id")
            if item_id is not None and item_id in seen_ids:
                continue
            if item_id is not None:
                seen_ids.add(item_id)
            candidates.append(item)
        if candidates and q == queries[0]:
            # Jika pencarian utama sudah menemukan kandidat cocok, cek apakah durasi dekat.
            if duration is None or any(
                abs(float(c.get("duration") or 0) - duration) <= 10.0 for c in candidates
            ):
                break

    if not candidates:
        return None

    def _score(item: dict) -> tuple[float, int]:
        item_dur = float(item.get("duration") or 0)
        dur_diff = abs(item_dur - duration) if (duration and item_dur) else 15.0
        # Prioritaskan kecocokan judul/artis jika durasi mirip.
        t_name = (item.get("trackName") or "").lower()
        a_name = (item.get("artistName") or "").lower()
        bonus = 0
        if track and track.lower() in t_name:
            bonus -= 5
        if artist and artist.lower() in a_name:
            bonus -= 5
        return (dur_diff + bonus, len(item.get("syncedLyrics") or "") * -1)

    best = min(candidates, key=_score)
    best_dur = float(best.get("duration") or 0)
    if duration and best_dur and abs(best_dur - duration) > 45.0:
        return None

    lines = parse_lrc(best["syncedLyrics"], total_duration=duration or best_dur or None)
    if not lines:
        return None

    return {
        "source": "lrclib",
        "track": best.get("trackName"),
        "artist": best.get("artistName"),
        "language": None,
        "duration": round(duration or best_dur, 2) if (duration or best_dur) else None,
        "model": "lrclib",
        "lines": lines,
    }


def _detect_device() -> tuple[str, str]:
    """Pilih device dan compute_type terbaik (CUDA jika ada, jika tidak CPU int8)."""
    try:
        import ctranslate2

        if ctranslate2.get_cuda_device_count() > 0:
            return "cuda", "float16"
    except Exception:
        pass
    return "cpu", "int8"


def _get_model():
    """Muat dan cache instance WhisperModel agar tidak dimuat berulang kali."""
    global _MODEL
    if _MODEL is not None:
        return _MODEL
    with _MODEL_LOCK:
        if _MODEL is not None:
            return _MODEL
        from faster_whisper import WhisperModel

        device, compute_type = _detect_device()
        _MODEL = WhisperModel(DEFAULT_MODEL, device=device, compute_type=compute_type)
        return _MODEL


def _load_audio_16k(audio_path: Path) -> np.ndarray:
    """Muat file audio menjadi array float32 mono 16 kHz untuk faster-whisper."""
    target_sr = 16000
    try:
        import soundfile as sf

        data, sr = sf.read(str(audio_path), dtype="float32", always_2d=True)
        mono = data.mean(axis=1)
        if sr != target_sr:
            import torch
            import torchaudio

            tensor = torch.from_numpy(mono).unsqueeze(0)
            mono = torchaudio.functional.resample(tensor, sr, target_sr).squeeze(0).numpy()
        return np.ascontiguousarray(mono, dtype=np.float32)
    except Exception:
        proc = subprocess.run(
            [
                "ffmpeg", "-nostdin", "-threads", "0",
                "-i", str(audio_path),
                "-f", "f32le", "-ac", "1", "-acodec", "pcm_f32le",
                "-ar", str(target_sr), "-",
            ],
            capture_output=True,
            check=True,
        )
        return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def _save_lyrics_json(data: dict, output_json_path: Path | None) -> None:
    if output_json_path is None:
        return
    output_json_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = output_json_path.with_name(output_json_path.name + ".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    tmp.replace(output_json_path)


def generate_lyrics(
    audio_path: Path,
    output_json_path: Path | None = None,
    language: str | None = None,
    on_progress: Callable[[int], None] | None = None,
    title: str | None = None,
    prefer_lrclib: bool = True,
) -> dict:
    """Buat lirik sinkron dari LRCLIB (prioritas) atau transkripsi AI Whisper (fallback).

    Args:
        audio_path: Path ke file audio (disarankan stem vocals.wav).
        output_json_path: Jika diisi, hasil JSON disimpan ke path ini secara atomik.
        language: Kode bahasa opsional untuk Whisper (mis. 'id', 'en'). None = otomatis.
        on_progress: Callback opsional menerima persentase (0..100).
        title: Judul lagu untuk pencarian lirik sinkron di LRCLIB.
        prefer_lrclib: Jika True dan `title` ada, coba LRCLIB lebih dulu.

    Returns:
        Dict berisi metadata sumber/bahasa dan daftar baris lirik (`lines`).
    """
    if prefer_lrclib and title:
        if on_progress:
            on_progress(15)
        lrclib_data = fetch_lrclib_lyrics(title, audio_path=audio_path)
        if lrclib_data and lrclib_data.get("lines"):
            _save_lyrics_json(lrclib_data, output_json_path)
            if on_progress:
                on_progress(100)
            return lrclib_data

    if not whisper_available():
        raise RuntimeError("Lirik tidak ditemukan di LRCLIB dan faster-whisper belum terpasang.")

    model = _get_model()
    audio_16k = _load_audio_16k(audio_path)
    segments, info = model.transcribe(
        audio_16k,
        language=language,
        word_timestamps=True,
        vad_filter=False,
    )

    duration = float(getattr(info, "duration", 0) or 0)
    lines: list[dict] = []

    for seg in segments:
        text = (seg.text or "").strip()
        if not text:
            continue

        words = []
        for w in seg.words or []:
            w_text = w.word or ""
            if not w_text:
                continue
            words.append({
                "start": round(float(w.start), 3),
                "end": round(float(w.end), 3),
                "text": w_text,
            })

        lines.append({
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "text": text,
            "words": words,
        })

        if on_progress and duration > 0:
            pct = min(99, max(0, int((float(seg.end) / duration) * 100)))
            on_progress(pct)

    data = {
        "source": "whisper",
        "language": getattr(info, "language", None),
        "duration": round(duration, 2) if duration > 0 else None,
        "model": DEFAULT_MODEL,
        "lines": lines,
    }

    _save_lyrics_json(data, output_json_path)
    if on_progress:
        on_progress(100)

    return data
