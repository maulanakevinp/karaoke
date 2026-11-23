#!/usr/bin/env bash
#
# Karaoke Studio - Mode Cepat (tanpa instalasi apa pun).
# Menjalankan server web statis lalu membuka browser.
#
#    bash start.sh          (port default 8000)
#    bash start.sh 8080     (pakai port lain)
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

PY=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done

if [ -z "$PY" ]; then
  echo "❌ python tidak ditemukan. Pasang Python dulu."
  exit 1
fi

PORT="${1:-8000}"

echo "🎤 Karaoke Studio - Mode Cepat"
echo "   Buka: http://localhost:${PORT}"
echo "   Tekan Ctrl+C untuk berhenti."

# Buka browser kalau ada (libs silent gagal di lingkungan tanpa GUI).
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 &
elif command -v open >/dev/null 2>&1; then
  open "http://localhost:${PORT}" >/dev/null 2>&1 &
fi

exec "$PY" -m http.server "$PORT"
