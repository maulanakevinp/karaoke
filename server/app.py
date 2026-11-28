#!/usr/bin/env python3
"""
Karaoke AI Server
=================

Server kecil yang:
  1. Menyajikan halaman Karaoke Studio (HTML/CSS/JS).
  2. Menyediakan API untuk memisahkan vokal dari lagu memakai Demucs (AI).

Cara pakai:
    bash tools/setup.sh      # sekali saja
    bash server/run.sh       # jalankan server
    buka http://localhost:5000
"""

from __future__ import annotations

import glob
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from collections import deque
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_file, send_from_directory

# Cek apakah yt-dlp tersedia (digunakan sebagai pengganti ytdl-core)
try:
    import yt_dlp
    YTDL_AVAILABLE = True
except ImportError:
    YTDL_AVAILABLE = False

# --------------------------------------------------------------------------- #
# Konfigurasi
# --------------------------------------------------------------------------- #

ROOT = Path(__file__).resolve().parent.parent          # folder /karaoke
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.lyrics_generator import _get_audio_duration, _save_lyrics_json, generate_lyrics, lyrics_available, parse_lrc  # noqa: E402

UPLOAD_DIR = ROOT / "server" / "uploads"
OUTPUT_DIR = ROOT / "server" / "separated"
LIBRARY_DIR = ROOT / "server" / "library"             # lagu hasil AI yang tersimpan
LIBRARY_INDEX = LIBRARY_DIR / "index.json"
MODEL = os.environ.get("DEMUCS_MODEL", "htdemucs")
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "250"))

YOUTUBE_URL_RE = re.compile(
    r"^https?://(?:www\.|m\.|music\.)?(?:youtube\.com/(?:watch\?|shorts/|embed/|live/)|youtu\.be/)\S+",
    re.IGNORECASE,
)

ALLOWED_EXT = {
    ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".flac", ".opus", ".wma",
    ".mp4", ".webm", ".mov", ".m4v", ".mkv",
}

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
LIBRARY_DIR.mkdir(parents=True, exist_ok=True)

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024

# Status pekerjaan, disimpan di memori (cukup untuk pemakaian pribadi).
JOBS: dict[str, dict] = {}
JOBS_LOCK = threading.Lock()

# Cache hasil pengecekan ketersediaan Demucs (import torch itu lambat).
_DEMUCS_CACHE: bool | None = None
DEMUCS_CHECK_LOCK = threading.Lock()

# --------------------------------------------------------------------------- #
# Util
# --------------------------------------------------------------------------- #


def demucs_available() -> bool:
    """Cek apakah modul demucs (dan torchcodec untuk menyimpan) bisa dipakai.

    Hasilnya di-cache karena mengimpor torch butuh beberapa detik.
    """
    global _DEMUCS_CACHE
    if _DEMUCS_CACHE is not None:
        return _DEMUCS_CACHE
    with DEMUCS_CHECK_LOCK:
        if _DEMUCS_CACHE is not None:
            return _DEMUCS_CACHE
        try:
            proc = subprocess.run(
                [sys.executable, "-c", "import demucs, soundfile; print(demucs.__version__)"],
                capture_output=True, text=True, timeout=120,
            )
            _DEMUCS_CACHE = proc.returncode == 0
        except Exception:
            _DEMUCS_CACHE = False
        return _DEMUCS_CACHE


def ffmpeg_available() -> bool:
    """ffmpeg dibutuhkan untuk mengubah audio YouTube (m4a/webm) menjadi WAV."""
    return shutil.which("ffmpeg") is not None


def update_job(job_id: str, **fields) -> None:
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(fields)


def get_job(job_id: str) -> dict | None:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        return dict(job) if job else None


# --------------------------------------------------------------------------- #
# Library (lagu hasil AI yang tersimpan agar tidak perlu diproses ulang)
# --------------------------------------------------------------------------- #

LIBRARY_LOCK = threading.Lock()


def _read_library() -> list[dict]:
    try:
        with LIBRARY_INDEX.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return []


def _write_library(items: list[dict]) -> None:
    tmp = LIBRARY_INDEX.with_name("index.json.tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(items, fh, ensure_ascii=False, indent=2)
    tmp.replace(LIBRARY_INDEX)


def library_list() -> list[dict]:
    """Daftar lagu tersimpan (yang filenya masih ada), terbaru lebih dulu."""
    with LIBRARY_LOCK:
        items = _read_library()
    alive = [it for it in items if (LIBRARY_DIR / it["id"] / it["karaoke"]).exists()]
    alive.sort(key=lambda it: it.get("created", 0), reverse=True)
    return alive


def library_entry(entry_id: str) -> dict | None:
    with LIBRARY_LOCK:
        for it in _read_library():
            if it.get("id") == entry_id:
                return it
    return None


def library_paths(entry: dict) -> tuple[Path | None, Path | None]:
    base = LIBRARY_DIR / entry["id"]
    kara = base / entry["karaoke"] if entry.get("karaoke") else None
    voc = base / entry["vocals"] if entry.get("vocals") else None
    return kara, voc


def library_lyrics_path(entry: dict) -> Path | None:
    base = LIBRARY_DIR / entry["id"]
    if entry.get("lyrics"):
        p = base / entry["lyrics"]
        return p if p.exists() else None
    candidate = base / "lyrics.json"
    return candidate if candidate.exists() else None


def set_library_lyrics(entry_id: str, lyrics_filename: str) -> None:
    with LIBRARY_LOCK:
        items = _read_library()
        for it in items:
            if it.get("id") == entry_id:
                it["lyrics"] = lyrics_filename
                _write_library(items)
                break


def add_to_library(
    entry_id: str,
    title: str,
    original: str,
    karaoke_src: Path,
    vocals_src: Path | None,
    created: float | None = None,
    youtube_video_id: str | None = None,
) -> dict:
    """Pindahkan hasil pemisahan ke folder library + catat di index.json."""
    dest = LIBRARY_DIR / entry_id
    dest.mkdir(parents=True, exist_ok=True)

    k_name = "karaoke" + Path(karaoke_src).suffix.lower()
    shutil.move(str(karaoke_src), str(dest / k_name))

    v_name = None
    if vocals_src is not None and Path(vocals_src).exists():
        v_name = "vocals" + Path(vocals_src).suffix.lower()
        shutil.move(str(vocals_src), str(dest / v_name))

    entry = {
        "id": entry_id,
        "title": title or original or entry_id,
        "original": original or entry_id,
        "created": created if created is not None else time.time(),
        "karaoke": k_name,
        "vocals": v_name,
        "youtube_video_id": youtube_video_id,
    }
    with LIBRARY_LOCK:
        items = [it for it in _read_library() if it.get("id") != entry_id]
        items.append(entry)
        _write_library(items)
    return entry


def delete_library_entry(entry_id: str) -> bool:
    with LIBRARY_LOCK:
        items = _read_library()
        keep = [it for it in items if it.get("id") != entry_id]
        found = len(keep) != len(items)
        if found:
            _write_library(keep)
    target = LIBRARY_DIR / entry_id
    if target.is_dir():
        shutil.rmtree(target, ignore_errors=True)
        found = True
    return found


def import_existing_outputs() -> int:
    """Impor hasil pemisahan lama di server/separated agar muncul di Library."""
    known = {it.get("id") for it in _read_library()}
    imported = 0
    for nv in sorted(OUTPUT_DIR.glob("**/no_vocals.*")):
        folder = nv.parent
        entry_id = folder.name
        if entry_id in known:
            continue
        voc = next(iter(sorted(folder.glob("vocals.*"))), None)
        try:
            add_to_library(
                entry_id,
                title=f"Hasil lama {entry_id[:8]}",
                original=entry_id,
                karaoke_src=nv,
                vocals_src=voc,
                created=os.path.getmtime(nv),
            )
            known.add(entry_id)
            imported += 1
            _prune_empty_dirs(folder, OUTPUT_DIR)
        except Exception:  # noqa: BLE001
            pass
    return imported


def resolve_media(media_id: str) -> tuple[Path | None, Path | None, str]:
    """Cari file karaoke/vokal dari job yang aktif ATAU dari Library.

    Mengembalikan (karaoke_path, vocals_path, label_nama).
    """
    job = get_job(media_id)
    if job and job.get("status") == "done":
        kara = Path(job["result_path"]) if job.get("result_path") else None
        voc = Path(job["vocals_path"]) if job.get("vocals_path") else None
        label = Path(job.get("filename", media_id)).stem
        return kara, voc, label
    entry = library_entry(media_id)
    if entry:
        kara, voc = library_paths(entry)
        return kara, voc, entry.get("title") or entry["id"]
    return None, None, media_id


def resolve_lyrics(media_id: str) -> Path | None:
    """Cari file lirik JSON dari job aktif ATAU dari Library."""
    job = get_job(media_id)
    if job and job.get("status") == "done" and job.get("lyrics_path"):
        p = Path(job["lyrics_path"])
        if p.exists():
            return p
    entry = library_entry(media_id)
    if entry:
        return library_lyrics_path(entry)
    return None


# --------------------------------------------------------------------------- #
# Pekerjaan pemisahan (berjalan di thread agar UI tidak memblokir)
# --------------------------------------------------------------------------- #

PROGRESS_RE = re.compile(r"(\d{1,3})%")


def _prune_empty_dirs(start: Path, stop: Path) -> None:
    """Hapus folder kosong dari `start` naik ke atas sampai `stop`."""
    cur = start
    while cur != stop and stop in cur.parents:
        try:
            if any(cur.iterdir()):
                break
            cur.rmdir()
        except OSError:
            break
        cur = cur.parent


def run_separation(job_id: str, input_path: Path, original_name: str) -> None:
    """Jalankan Demucs dan perbarui status pekerjaan."""
    started = time.time()
    update_job(job_id, status="processing", progress=0, message="Menyiapkan model AI…")

    cmd = [
        sys.executable, str(ROOT / "tools" / "demucs_runner.py"),
        "--two-stems=vocals",          # hanya pisahkan vokal vs sisanya
        "-n", MODEL,
        "-o", str(OUTPUT_DIR),
        str(input_path),
    ]

    # Simpan beberapa baris terakhir keluaran Demucs untuk diagnosa bila gagal.
    tail_lines: deque[str] = deque(maxlen=25)

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            cwd=str(ROOT),
        )

        has_lyrics_ai = lyrics_available()
        last_progress = 0
        if proc.stdout is not None:
            for line in proc.stdout:
                clean = line.rstrip()
                if clean:
                    tail_lines.append(clean)
                m = PROGRESS_RE.search(line)
                if m:
                    raw_pct = min(99, int(m.group(1)))
                    pct = int(raw_pct * 0.85) if has_lyrics_ai else raw_pct
                    if pct > last_progress:
                        last_progress = pct
                        update_job(
                            job_id,
                            progress=pct,
                            message=f"Memisahkan vokal… {raw_pct}%",
                            elapsed=round(time.time() - started, 1),
                        )

        proc.wait()

        if proc.returncode != 0:
            detail = " | ".join(list(tail_lines)[-3:]) or "tidak ada detail"
            raise RuntimeError(
                f"Demucs keluar dengan kode {proc.returncode}. Terakhir: {detail}"
            )

        # Cari file hasil "no_vocals".
        stem = Path(original_name).stem
        pattern = str(OUTPUT_DIR / MODEL / stem / "no_vocals.*")
        matches = glob.glob(pattern)
        if not matches:
            # Fallback: cari file no_vocals mana pun yang baru dibuat.
            matches = sorted(
                glob.glob(str(OUTPUT_DIR / "**" / "no_vocals.*"), recursive=True),
                key=os.path.getmtime, reverse=True,
            )
        if not matches:
            raise RuntimeError("Hasil pemisahan tidak ditemukan.")

        result = Path(matches[0])

        # Stem vokal (untuk fitur "vokal panduan" di aplikasi).
        v_matches = sorted(
            glob.glob(str(OUTPUT_DIR / MODEL / stem / "vocals.*"))
            or glob.glob(str(OUTPUT_DIR / "**" / "vocals.*"), recursive=True),
            key=os.path.getmtime,
            reverse=True,
        )
        vocals = Path(v_matches[0]) if v_matches else None

        # Simpan permanen ke Library agar tidak perlu proses ulang.
        entry = add_to_library(
            entry_id=job_id,
            title=stem,
            original=original_name,
            karaoke_src=result,
            vocals_src=vocals,
            created=started,
            youtube_video_id=(get_job(job_id) or {}).get("youtube_video_id"),
        )
        karaoke_path, vocals_path = library_paths(entry)

        # Bersihkan folder keluaran Demucs yang kini sudah kosong.
        _prune_empty_dirs(result.parent, OUTPUT_DIR)

        lyrics_path: Path | None = None
        done_message = "Selesai! Tersimpan di Library."
        if has_lyrics_ai:
            source_for_lyrics = vocals_path if (vocals_path and vocals_path.exists()) else karaoke_path
            if source_for_lyrics and source_for_lyrics.exists():
                lyrics_dest = LIBRARY_DIR / entry["id"] / "lyrics.json"
                update_job(
                    job_id,
                    progress=86,
                    message="Membuat lirik lagu dengan AI…",
                    elapsed=round(time.time() - started, 1),
                )
                try:
                    def _on_lyrics_progress(lpct: int) -> None:
                        update_job(
                            job_id,
                            progress=min(99, 86 + int(lpct * 0.13)),
                            message=f"Membuat lirik lagu dengan AI… {lpct}%",
                            elapsed=round(time.time() - started, 1),
                        )

                    lyr_data = generate_lyrics(
                        source_for_lyrics,
                        output_json_path=lyrics_dest,
                        on_progress=_on_lyrics_progress,
                        title=stem,
                    )
                    set_library_lyrics(entry["id"], "lyrics.json")
                    lyrics_path = lyrics_dest
                    src_label = "LRCLIB" if lyr_data.get("source") == "lrclib" else "AI Whisper"
                    done_message = f"Selesai! Vokal & lirik ({src_label}) tersimpan di Library."
                except Exception as lyr_exc:  # noqa: BLE001
                    tail_lines.append(f"[lyrics] {lyr_exc}")
                    done_message = f"Selesai! (Lirik gagal dibuat: {lyr_exc})"

        update_job(
            job_id,
            status="done",
            progress=100,
            message=done_message,
            result_path=str(karaoke_path),
            vocals_path=str(vocals_path) if vocals_path else None,
            lyrics_path=str(lyrics_path) if lyrics_path else None,
            library_id=entry["id"],
            elapsed=round(time.time() - started, 1),
        )

    except Exception as exc:  # noqa: BLE001
        update_job(
            job_id,
            status="error",
            message=f"Gagal: {exc}",
            log=list(tail_lines)[-12:],
            elapsed=round(time.time() - started, 1),
        )
    finally:
        try:
            input_path.unlink(missing_ok=True)
        except Exception:
            pass


# --------------------------------------------------------------------------- #
# Pekerjaan YouTube (unduh audio lalu pisahkan vokalnya seperti biasa)
# --------------------------------------------------------------------------- #


def download_youtube_audio(url: str, dest_stem: str, on_progress=None) -> tuple[Path, str, str | None]:
    """Unduh audio dari sebuah link YouTube dan ubah ke WAV (memakai ffmpeg)."""
    def _hook(status: dict) -> None:
        if on_progress and status.get("status") == "downloading":
            total = status.get("total_bytes") or status.get("total_bytes_estimate") or 0
            got = status.get("downloaded_bytes") or 0
            if total:
                on_progress(int(got * 100 / total))

    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "format": "bestaudio/best",
        "outtmpl": str(UPLOAD_DIR / dest_stem) + ".%(ext)s",
        "progress_hooks": [_hook],
        "postprocessors": [
            {"key": "FFmpegExtractAudio", "preferredcodec": "wav"},
        ],
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)

    title = (info or {}).get("title") or dest_stem
    youtube_video_id = (info or {}).get("id")
    wav = UPLOAD_DIR / f"{dest_stem}.wav"
    if not wav.exists():
        candidates = [p for p in UPLOAD_DIR.glob(f"{dest_stem}.*") if p.is_file()]
        if not candidates:
            raise RuntimeError("Hasil unduhan tidak ditemukan.")
        wav = max(candidates, key=os.path.getmtime)
    return wav, title, youtube_video_id


def run_youtube_job(job_id: str, url: str) -> None:
    """Unduh audio dari YouTube, lalu lanjutkan ke pipeline pemisahan Demucs."""
    started = time.time()
    update_job(job_id, status="processing", progress=0,
               message="Mengunduh audio dari YouTube…")

    def on_download(pct: int) -> None:
        update_job(job_id, progress=pct,
                   message=f"Mengunduh dari YouTube… {pct}%",
                   elapsed=round(time.time() - started, 1))

    try:
        wav, title, youtube_video_id = download_youtube_audio(url, job_id, on_download)
    except Exception as exc:  # noqa: BLE001
        update_job(job_id, status="error",
                   message=f"Gagal mengunduh dari YouTube: {exc}",
                   elapsed=round(time.time() - started, 1))
        return

    update_job(job_id, youtube_video_id=youtube_video_id)
    safe_title = re.sub(r'[\\/:*?"<>|]+', "_", title).strip() or job_id
    update_job(job_id, filename=f"{safe_title}.wav",
               message="Unduhan selesai. Memisahkan vokal…")
    # Lanjutkan dengan pipeline pemisahan yang sama seperti unggahan biasa,
    # sehingga hasilnya otomatis masuk ke Library dengan judul video.
    run_separation(job_id, wav, f"{safe_title}.wav")


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #


@app.post("/api/youtube")
def api_youtube():
    """Unduh audio dari sebuah link YouTube, lalu pisahkan vokalnya (Mode AI)."""
    if not YTDL_AVAILABLE:
        return jsonify({
            "error": "yt-dlp belum terpasang. Jalankan tools\\setup.bat (Windows) "
                     "atau bash tools/setup.sh (Linux)."
        }), 503
    if not demucs_available():
        return jsonify({
            "error": "Demucs belum terpasang di server. Jalankan tools\\setup.bat "
                     "(Windows) atau bash tools/setup.sh (Linux)."
        }), 503
    if not ffmpeg_available():
        return jsonify({
            "error": "ffmpeg belum terpasang (dibutuhkan untuk mengubah audio "
                     "YouTube). Pasang ffmpeg lalu coba lagi."
        }), 503

    data = request.get_json(silent=True) or {}
    url = str(data.get("url", "")).strip()
    if not url:
        return jsonify({"error": "Link YouTube masih kosong."}), 400
    if not YOUTUBE_URL_RE.match(url):
        return jsonify({"error": "Link YouTube tidak valid."}), 400

    job_id = uuid.uuid4().hex
    with JOBS_LOCK:
        JOBS[job_id] = {
            "id": job_id,
            "filename": "YouTube",
            "status": "queued",
            "progress": 0,
            "message": "Menunggu diproses…",
            "started": time.time(),
        }

    threading.Thread(target=run_youtube_job, args=(job_id, url), daemon=True).start()
    return jsonify({"jobId": job_id}), 202


@app.post("/api/upload")
def api_upload():
    """Upload file audio/video dari frontend untuk diproses dengan AI."""
    if "file" not in request.files:
        return jsonify({"error": "Tidak ada file yang diupload."}), 400
    
    filename = request.form.get("filename", request.files["file"].filename)
    if not filename:
        return jsonify({"error": "Nama file diperlukan."}), 400
    
    # Simpan file sementara di folder uploads
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        return jsonify({"error": f"Ekstensi {ext} tidak didukung."}), 415
    
    job_id = uuid.uuid4().hex
    safe_name = f"{job_id}{ext}"
    input_path = UPLOAD_DIR / safe_name
    
    # Simpan file yang dikirim
    f = request.files["file"]
    f.save(input_path)
    
    # Tambahkan ke queue pekerjaan
    with JOBS_LOCK:
        JOBS[job_id] = {
            "id": job_id,
            "filename": filename,
            "status": "queued",
            "progress": 0,
            "message": "Menunggu diproses…",
            "started": time.time(),
        }
    
    threading.Thread(
        target=run_separation,
        args=(job_id, input_path, filename),
        daemon=True,
    ).start()
    
    return jsonify({"jobId": job_id}), 202


@app.get("/api/status")
def api_status():
    ok = demucs_available()
    return jsonify({
        "ok": ok,
        "model": MODEL,
        "maxUploadMB": MAX_UPLOAD_MB,
        "youtube": YTDL_AVAILABLE and ffmpeg_available(),
        "lyrics": lyrics_available(),
        "message": (
            "Server AI siap." if ok else
            "Demucs belum terpasang. Jalankan: tools\\setup.bat (Windows) atau bash tools/setup.sh (Linux)."
        ),
    })


@app.post("/api/separate")
def api_separate():
    if not demucs_available():
        return jsonify({
            "error": "Demucs belum terpasang di server. Jalankan: tools\\setup.bat (Windows) atau bash tools/setup.sh (Linux)."
        }), 503

    if "file" not in request.files:
        return jsonify({"error": "Tidak ada file yang dikirim."}), 400

    f = request.files["file"]
    if not f.filename:
        return jsonify({"error": "Nama file kosong."}), 400

    ext = Path(f.filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        return jsonify({"error": f"Ekstensi {ext} tidak didukung."}), 415

    job_id = uuid.uuid4().hex
    safe_name = f"{job_id}{ext}"
    input_path = UPLOAD_DIR / safe_name
    f.save(input_path)

    with JOBS_LOCK:
        JOBS[job_id] = {
            "id": job_id,
            "filename": f.filename,
            "status": "queued",
            "progress": 0,
            "message": "Menunggu diproses…",
            "started": time.time(),
        }

    threading.Thread(
        target=run_separation,
        args=(job_id, input_path, f.filename),
        daemon=True,
    ).start()

    return jsonify({"jobId": job_id}), 202


@app.get("/api/jobs/<job_id>")
def api_job(job_id: str):
    job = get_job(job_id)
    if not job:
        return jsonify({"error": "Pekerjaan tidak ditemukan."}), 404
    resp = {
        "id": job["id"],
        "status": job["status"],
        "progress": job.get("progress", 0),
        "message": job.get("message", ""),
        "elapsed": job.get("elapsed", round(time.time() - job["started"], 1)),
    }
    if job["status"] == "done":
        resp["resultUrl"] = f"/api/result/{job_id}"
        if job.get("vocals_path"):
            resp["vocalsUrl"] = f"/api/result/{job_id}/vocals"
        if job.get("lyrics_path"):
            resp["lyricsUrl"] = f"/api/result/{job_id}/lyrics"
        if job.get("library_id"):
            resp["libraryId"] = job["library_id"]
        if job.get("youtube_video_id"):
            resp["youtubeVideoId"] = job["youtube_video_id"]
    if job["status"] == "error" and job.get("log"):
        resp["log"] = job["log"]

    return jsonify(resp)


@app.get("/api/stream/<media_id>")
def api_stream(media_id: str):
    """Alirkan file audio (karaoke atau vokal) — dari job aktif atau Library.
    
    Endpoint ini digunakan untuk memuat lagu dari server (bukan hanya file lokal).
    """
    kara, voc, label = resolve_media(media_id)
    
    # Coba stream karaoke (tanpa vokal)
    if kara and kara.exists():
        return send_file(kara, mimetype="audio/wav", as_attachment=False,
                         download_name="karaoke-" + label + ".wav")
    
    # Fallback: stream vokal (untuk vokal panduan)
    if voc and voc.exists():
        return send_file(voc, mimetype="audio/wav", as_attachment=False,
                         download_name="vocals-" + label + ".wav")
    
    abort(404)


@app.get("/api/result/<media_id>")
def api_result(media_id: str):
    """Alirkan file karaoke (tanpa vokal) — dari job aktif atau Library."""
    kara, _voc, label = resolve_media(media_id)
    if not kara or not kara.exists():
        abort(404)
    return send_file(kara, mimetype="audio/wav", as_attachment=False,
                     download_name="karaoke-" + label + ".wav")


@app.get("/api/stream/<media_id>/vocals")
def api_stream_vocals(media_id: str):
    """Alirkan file vokal saja (untuk "vokal panduan" di browser)."""
    _kara, voc, label = resolve_media(media_id)
    if not voc or not voc.exists():
        abort(404)
    return send_file(voc, mimetype="audio/wav", as_attachment=False,
                     download_name="vocals-" + label + ".wav")


@app.get("/api/result/<media_id>/vocals")
def api_result_vocals(media_id: str):
    """Stem vokal saja (untuk pemutaran "vokal panduan" di browser)."""
    _kara, voc, label = resolve_media(media_id)
    if not voc or not voc.exists():
        abort(404)
    return send_file(voc, mimetype="audio/wav", as_attachment=False,
                     download_name="vocals-" + label + ".wav")


@app.get("/api/result/<media_id>/lyrics")
def api_result_lyrics(media_id: str):
    """Kembalikan lirik dengan timestamp (JSON) untuk lagu hasil AI atau Library."""
    lyr = resolve_lyrics(media_id)
    if not lyr or not lyr.exists():
        abort(404)
    return send_file(lyr, mimetype="application/json", as_attachment=False)


@app.get("/api/download/<media_id>")
def api_download(media_id: str):
    """Unduh hasil karaoke sebagai lampiran (untuk disimpan pemakai)."""
    kara, _voc, label = resolve_media(media_id)
    if not kara or not kara.exists():
        abort(404)
    return send_file(kara, mimetype="audio/wav", as_attachment=True,
                     download_name="karaoke-" + label + ".wav")


@app.get("/api/download/<media_id>/vocals")
def api_download_vocals(media_id: str):
    """Unduh stem vokal saja."""
    _kara, voc, label = resolve_media(media_id)
    if not voc or not voc.exists():
        abort(404)
    return send_file(voc, mimetype="audio/wav", as_attachment=True,
                     download_name="vocals-" + label + ".wav")


# --------------------------------------------------------------------------- #
# Library — daftar lagu hasil AI yang tersimpan
# --------------------------------------------------------------------------- #


@app.get("/api/library")
def api_library():
    items = []
    for entry in library_list():
        kara, voc = library_paths(entry)
        lyr = library_lyrics_path(entry)
        has_lyrics = bool(lyr and lyr.exists())
        items.append({
            "id": entry["id"],
            "title": entry.get("title") or entry["id"],
            "original": entry.get("original", ""),
            "youtubeVideoId": entry.get("youtube_video_id"),
            "created": entry.get("created", 0),
            "hasVocals": bool(voc and voc.exists()),
            "hasLyrics": has_lyrics,
            "karaokeUrl": f"/api/result/{entry['id']}",
            "vocalsUrl": f"/api/result/{entry['id']}/vocals" if (voc and voc.exists()) else None,
            "lyricsUrl": f"/api/result/{entry['id']}/lyrics" if has_lyrics else None,
            "downloadUrl": f"/api/download/{entry['id']}",
            "sizeBytes": (kara.stat().st_size if kara and kara.exists() else 0),
        })
    return jsonify({"items": items})


def _run_lyrics_job(job_id: str, entry_id: str, title: str, audio_src: Path, kara_path: Path | None, voc_path: Path | None) -> None:
    started = time.time()
    update_job(job_id, status="processing", progress=5, message="Mencari lirik (LRCLIB / AI)…")
    lyrics_dest = LIBRARY_DIR / entry_id / "lyrics.json"
    try:
        def _on_progress(pct: int) -> None:
            update_job(
                job_id,
                progress=max(5, min(99, pct)),
                message=f"Membuat lirik lagu… {pct}%",
                elapsed=round(time.time() - started, 1),
            )

        lyr_data = generate_lyrics(
            audio_src,
            output_json_path=lyrics_dest,
            on_progress=_on_progress,
            title=title,
        )
        set_library_lyrics(entry_id, "lyrics.json")
        src_label = "LRCLIB" if lyr_data.get("source") == "lrclib" else "AI Whisper"
        update_job(
            job_id,
            status="done",
            progress=100,
            message=f"Lirik selesai dibuat ({src_label})!",
            result_path=str(kara_path) if kara_path else None,
            vocals_path=str(voc_path) if voc_path else None,
            lyrics_path=str(lyrics_dest),
            library_id=entry_id,
            elapsed=round(time.time() - started, 1),
        )
    except Exception as exc:  # noqa: BLE001
        update_job(
            job_id,
            status="error",
            message=f"Gagal membuat lirik: {exc}",
            elapsed=round(time.time() - started, 1),
        )


@app.post("/api/library/<entry_id>/lyrics")
def api_library_generate_lyrics(entry_id: str):
    """Buat lirik otomatis untuk lagu yang sudah ada di Library."""
    if not lyrics_available():
        return jsonify({"error": "faster-whisper belum terpasang di server."}), 503
    entry = library_entry(entry_id)
    if not entry:
        return jsonify({"error": "Lagu tidak ditemukan di Library."}), 404
    kara, voc = library_paths(entry)
    audio_src = voc if (voc and voc.exists()) else kara
    if not audio_src or not audio_src.exists():
        return jsonify({"error": "File audio untuk lagu ini tidak ditemukan."}), 404

    job_id = uuid.uuid4().hex
    with JOBS_LOCK:
        JOBS[job_id] = {
            "id": job_id,
            "filename": entry.get("title") or entry_id,
            "status": "queued",
            "progress": 0,
            "message": "Menyiapkan pembuatan lirik…",
            "started": time.time(),
        }
    threading.Thread(
        target=_run_lyrics_job,
        args=(job_id, entry_id, entry.get("title") or entry_id, audio_src, kara, voc),
        daemon=True,
    ).start()
    return jsonify({"jobId": job_id}), 202


@app.post("/api/library/<entry_id>/lyrics/upload")
def api_library_upload_lyrics(entry_id: str):
    """Simpan file/teks .lrc yang diunggah pengguna ke Library."""
    entry = library_entry(entry_id)
    if not entry:
        return jsonify({"error": "Lagu tidak ditemukan di Library."}), 404

    lrc_text = ""
    if "file" in request.files:
        raw = request.files["file"].read()
        lrc_text = raw.decode("utf-8-sig", errors="replace")
    else:
        data = request.get_json(silent=True) or {}
        lrc_text = str(data.get("lrc", ""))

    if not lrc_text.strip():
        return jsonify({"error": "Isi file LRC kosong."}), 400

    kara, voc = library_paths(entry)
    dur = _get_audio_duration(kara if (kara and kara.exists()) else voc)
    lines = parse_lrc(lrc_text, total_duration=dur)
    if not lines:
        return jsonify({"error": "Format LRC tidak valid atau tidak ada baris dengan timestamp [mm:ss.xx]."}), 400

    lyrics_dest = LIBRARY_DIR / entry_id / "lyrics.json"
    payload = {
        "source": "upload",
        "track": entry.get("title"),
        "artist": None,
        "language": None,
        "duration": round(dur, 2) if dur else None,
        "model": "lrc-upload",
        "lines": lines,
    }
    _save_lyrics_json(payload, lyrics_dest)
    set_library_lyrics(entry_id, "lyrics.json")

    return jsonify({
        "ok": True,
        "linesCount": len(lines),
        "lyricsUrl": f"/api/result/{entry_id}/lyrics",
    })


@app.delete("/api/library/<entry_id>")
def api_library_delete(entry_id: str):
    if not delete_library_entry(entry_id):
        return jsonify({"error": "Lagu tidak ditemukan di Library."}), 404
    return jsonify({"ok": True})


@app.patch("/api/library/<entry_id>")
def api_library_rename(entry_id: str):
    """Ganti judul lagu di Library (mis. hasil impor lama yang masih berupa kode)."""
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()
    if not title:
        return jsonify({"error": "Judul tidak boleh kosong."}), 400
    title = title[:120]

    with LIBRARY_LOCK:
        items = _read_library()
        found = False
        for it in items:
            if it.get("id") == entry_id:
                it["title"] = title
                found = True
                break
        if not found:
            return jsonify({"error": "Lagu tidak ditemukan di Library."}), 404
        _write_library(items)
    return jsonify({"ok": True, "title": title})


@app.get("/api/models")
def api_models():
    try:
        from demucs.pretrained import get_model  # noqa: F401
        return jsonify({"models": ["htdemucs", "htdemucs_ft", "mdx_extra"], "current": MODEL})
    except Exception:
        return jsonify({"models": [], "current": MODEL})


# --------------------------------------------------------------------------- #
# Sajikan halaman web (agar satu port untuk semuanya)
# --------------------------------------------------------------------------- #


@app.get("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:path>")
def static_files(path: str):
    target = ROOT / path
    if target.is_file():
        return send_from_directory(ROOT, path)
    abort(404)


@app.errorhandler(413)
def too_large(_):
    return jsonify({"error": f"File terlalu besar. Maksimal {MAX_UPLOAD_MB} MB."}), 413


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    has_demucs = demucs_available()
    imported = import_existing_outputs()
    print("=" * 60)
    print("🎤 Karaoke Studio — Server AI")
    print("=" * 60)
    print(f"   Mode AI     : {'AKTIF ✅' if has_demucs else 'TIDAK AKTIF ❌'}")
    if not has_demucs:
        print("                  Jalankan:  tools\\setup.bat (Windows)  atau  bash tools/setup.sh (Linux)")
    print(f"   Model       : {MODEL}")
    print(f"   Library     : {len(library_list())} lagu tersimpan"
          + (f" (+{imported} diimpor)" if imported else ""))
    print(f"   Folder      : {LIBRARY_DIR}")
    print(f"   Buka di     : http://localhost:{port}")
    print("=" * 60)
    app.run(host="0.0.0.0", port=port, threaded=True)
