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

# --------------------------------------------------------------------------- #
# Konfigurasi
# --------------------------------------------------------------------------- #

ROOT = Path(__file__).resolve().parent.parent          # folder /karaoke
UPLOAD_DIR = ROOT / "server" / "uploads"
OUTPUT_DIR = ROOT / "server" / "separated"
MODEL = os.environ.get("DEMUCS_MODEL", "htdemucs")
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "250"))

ALLOWED_EXT = {
    ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".flac", ".opus", ".wma",
    ".mp4", ".webm", ".mov", ".m4v", ".mkv",
}

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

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


def update_job(job_id: str, **fields) -> None:
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(fields)


def get_job(job_id: str) -> dict | None:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        return dict(job) if job else None


# --------------------------------------------------------------------------- #
# Pekerjaan pemisahan (berjalan di thread agar UI tidak memblokir)
# --------------------------------------------------------------------------- #

PROGRESS_RE = re.compile(r"(\d{1,3})%")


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

        last_progress = 0
        if proc.stdout is not None:
            for line in proc.stdout:
                clean = line.rstrip()
                if clean:
                    tail_lines.append(clean)
                m = PROGRESS_RE.search(line)
                if m:
                    pct = min(99, int(m.group(1)))
                    if pct > last_progress:
                        last_progress = pct
                        update_job(
                            job_id,
                            progress=pct,
                            message=f"Memisahkan vokal… {pct}%",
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
        rel = result.relative_to(OUTPUT_DIR)

        # Stem vokal (untuk fitur "vokal panduan" di aplikasi).
        vocals_rel = None
        v_matches = glob.glob(str(OUTPUT_DIR / MODEL / stem / "vocals.*"))
        if not v_matches:
            v_matches = sorted(
                glob.glob(str(OUTPUT_DIR / "**" / "vocals.*"), recursive=True),
                key=os.path.getmtime, reverse=True,
            )
        if v_matches:
            vocals_rel = str(Path(v_matches[0]).relative_to(OUTPUT_DIR))

        update_job(
            job_id,
            status="done",
            progress=100,
            message="Selesai!",
            result_rel=str(rel),
            vocals_rel=vocals_rel,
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
# API
# --------------------------------------------------------------------------- #


@app.get("/api/status")
def api_status():
    ok = demucs_available()
    return jsonify({
        "ok": ok,
        "model": MODEL,
        "maxUploadMB": MAX_UPLOAD_MB,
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
        if job.get("vocals_rel"):
            resp["vocalsUrl"] = f"/api/result/{job_id}/vocals"
    if job["status"] == "error" and job.get("log"):
        resp["log"] = job["log"]

    return jsonify(resp)


@app.get("/api/result/<job_id>")
def api_result(job_id: str):
    job = get_job(job_id)
    if not job or job.get("status") != "done" or not job.get("result_rel"):
        abort(404)
    path = OUTPUT_DIR / job["result_rel"]
    if not path.exists():
        abort(404)
    return send_file(path, mimetype="audio/wav", as_attachment=False,
                     download_name="karaoke-" + job["filename"].rsplit(".", 1)[0] + ".wav")


@app.get("/api/result/<job_id>/vocals")
def api_result_vocals(job_id: str):
    """Stem vokal saja (untuk pemutaran "vokal panduan" di browser)."""
    job = get_job(job_id)
    if not job or job.get("status") != "done" or not job.get("vocals_rel"):
        abort(404)
    path = OUTPUT_DIR / job["vocals_rel"]
    if not path.exists():
        abort(404)
    return send_file(path, mimetype="audio/wav", as_attachment=False,
                     download_name="vocals-" + Path(job["filename"]).stem + ".wav")


@app.get("/api/download/<job_id>")
def api_download(job_id: str):
    """Unduh hasil sebagai lampiran (untuk disimpan pemakai)."""
    job = get_job(job_id)
    if not job or job.get("status") != "done" or not job.get("result_rel"):
        abort(404)
    path = OUTPUT_DIR / job["result_rel"]
    if not path.exists():
        abort(404)
    name = "karaoke-" + Path(job["filename"]).stem + ".wav"
    return send_file(path, mimetype="audio/wav", as_attachment=True, download_name=name)


@app.get("/api/download/<job_id>/vocals")
def api_download_vocals(job_id: str):
    """Unduh stem vokal saja."""
    job = get_job(job_id)
    if not job or job.get("status") != "done" or not job.get("vocals_rel"):
        abort(404)
    path = OUTPUT_DIR / job["vocals_rel"]
    if not path.exists():
        abort(404)
    name = "vocals-" + Path(job["filename"]).stem + ".wav"
    return send_file(path, mimetype="audio/wav", as_attachment=True, download_name=name)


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
    print("=" * 60)
    print("🎤 Karaoke Studio — Server AI")
    print("=" * 60)
    print(f"   Mode AI     : {'AKTIF ✅' if has_demucs else 'TIDAK AKTIF ❌'}")
    if not has_demucs:
        print("                  Jalankan:  tools\\setup.bat (Windows)  atau  bash tools/setup.sh (Linux)")
    print(f"   Model       : {MODEL}")
    print(f"   Buka di     : http://localhost:{port}")
    print("=" * 60)
    app.run(host="0.0.0.0", port=port, threaded=True)
