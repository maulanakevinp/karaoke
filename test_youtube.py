#!/usr/bin/env python3
"""
Uji cepat fitur "Proses dari YouTube".

Server harus sudah berjalan (bash server/run.sh). Contoh:

    python3 test_youtube.py                 # uji status + validasi link
    python3 test_youtube.py <link-youtube>  # uji penuh: unduh + pisahkan + Library
    PORT=5066 python3 test_youtube.py       # server di port lain

Butuh paket `requests` (pip install requests).
"""

import json
import os
import sys
import time

import requests

BASE_URL = os.environ.get("BASE_URL", "http://localhost:" + os.environ.get("PORT", "5000"))


def test_status() -> bool:
    print("Testing GET /api/status ...")
    try:
        data = requests.get(f"{BASE_URL}/api/status", timeout=10).json()
    except Exception as exc:  # noqa: BLE001
        print(f"  Error: {exc}")
        return False
    print("  " + json.dumps(data, ensure_ascii=False))
    if not data.get("ok"):
        print("  ! Demucs belum terpasang di server.")
    if not data.get("youtube"):
        print("  ! Fitur YouTube tidak aktif (butuh yt-dlp + ffmpeg di server).")
    return True


def test_validation() -> bool:
    print("Testing POST /api/youtube (validasi) ...")
    ok = True
    for payload, expected in (({"url": ""}, 400), ({"url": "bukan-link"}, 400)):
        try:
            r = requests.post(f"{BASE_URL}/api/youtube", json=payload, timeout=10)
        except Exception as exc:  # noqa: BLE001
            print(f"  Error: {exc}")
            return False
        good = r.status_code == expected
        ok = ok and good
        print(f"  {payload!r} -> {r.status_code} {'OK' if good else 'UNEXPECTED'}")
    return ok


def test_full(url: str) -> bool:
    print(f"Testing POST /api/youtube (penuh) untuk {url} ...")
    try:
        r = requests.post(f"{BASE_URL}/api/youtube", json={"url": url}, timeout=30)
    except Exception as exc:  # noqa: BLE001
        print(f"  Error: {exc}")
        return False
    if r.status_code != 202:
        print(f"  Gagal memulai: {r.status_code} {r.text}")
        return False
    job_id = r.json()["jobId"]
    print(f"  jobId = {job_id} (tunggu hingga selesai ...)")

    started = time.time()
    while time.time() - started < 900:
        time.sleep(5)
        job = requests.get(f"{BASE_URL}/api/jobs/{job_id}", timeout=10).json()
        print(f"  {job.get('status')} {job.get('progress')}% - {job.get('message')}")
        if job.get("status") == "done":
            lib = requests.get(f"{BASE_URL}/api/library", timeout=10).json()
            print("  Tersimpan di Library:", [it["title"] for it in lib.get("items", [])][:3])
            return True
        if job.get("status") == "error":
            print("  Error:", job.get("log") or job.get("message"))
            return False
    print("  Timeout menunggu job selesai.")
    return False


if __name__ == "__main__":
    print("=" * 60)
    print("Testing Karaoke YouTube Feature")
    print("=" * 60)

    results = [("Status", test_status()), ("Validasi", test_validation())]
    if len(sys.argv) > 1:
        results.append(("Unduh + pisah", test_full(sys.argv[1])))

    print("\n" + "=" * 60)
    for name, passed in results:
        print(f"  {name}: {'PASS' if passed else 'FAIL'}")
    print("=" * 60)
    sys.exit(0 if all(p for _, p in results) else 1)
