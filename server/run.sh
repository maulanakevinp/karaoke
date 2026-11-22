#!/usr/bin/env bash
#
# Jalankan server Karaoke Studio (mode AI).
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV="$ROOT/.venv"

if [ ! -d "$VENV" ]; then
  echo "❌ Virtual environment belum ada."
  echo "   Jalankan dulu:  bash tools/setup.sh"
  exit 1
fi

# shellcheck disable=SC1091
source "$VENV/bin/activate"

export PORT="${PORT:-5000}"
exec python "$ROOT/server/app.py"
