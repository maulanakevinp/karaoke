#!/usr/bin/env bash
#
# Setup mode AI Karaoke Studio (Demucs).
# Membuat virtual environment, memasang dependensi yang TEPAT (CPU atau CUDA),
# dan mengunduh model AI.
#
# Jalankan sekali saja:
#   bash tools/setup.sh
#
# Opsi:
#   KARAOKE_TORCH=cpu    paksa versi CPU  (hemat disk ±3 GB)
#   KARAOKE_TORCH=cuda   paksa versi CUDA (perlu GPU NVIDIA)
#   (default: otomatis mendeteksi GPU NVIDIA)
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV="$ROOT/.venv"

CPU_INDEX="https://download.pytorch.org/whl/cpu"

echo "🎤 Karaoke Studio — Setup Mode AI (Demucs)"
echo "-------------------------------------------"

if ! command -v python3 >/dev/null 2>&1; then
  echo "❌ python3 tidak ditemukan. Pasang Python 3.10–3.12 dulu." >&2
  exit 1
fi

PYVER="$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
echo "🐍 Python terdeteksi: $PYVER"
case "$PYVER" in
  3.10|3.11|3.12) ;;
  *)
    echo "⚠️  Demucs diuji pada Python 3.10–3.12. Versi kamu ($PYVER) mungkin bermasalah."
    echo "    Jika pemasangan gagal, pasang Python 3.11 lalu jalankan ulang script ini."
    ;;
esac

# --------------------------------------------------------------------------- #
# Pilih varian PyTorch: CPU atau CUDA
# --------------------------------------------------------------------------- #
FLAVOR="${KARAOKE_TORCH:-auto}"
if [ "$FLAVOR" = "auto" ]; then
  if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
    FLAVOR="cuda"
  else
    FLAVOR="cpu"
  fi
fi

if [ "$FLAVOR" = "cuda" ]; then
  echo "🎮 GPU NVIDIA terdeteksi — memakai PyTorch versi CUDA (lebih cepat)."
else
  echo "💻 Tanpa GPU NVIDIA — memakai PyTorch versi CPU (hemat disk ±3 GB)."
fi

if [ ! -d "$VENV" ]; then
  echo "📦 Membuat virtual environment di .venv ..."
  python3 -m venv "$VENV"
fi

# shellcheck disable=SC1091
source "$VENV/bin/activate"

echo "⬆️  Memperbarui pip ..."
python -m pip install --upgrade pip >/dev/null

# --------------------------------------------------------------------------- #
# Pasang PyTorch + torchcodec dari index yang benar
# --------------------------------------------------------------------------- #
if [ "$FLAVOR" = "cuda" ]; then
  echo "⬇️  Memasang PyTorch (CUDA) — unduhan besar, mohon sabar ..."
  python -m pip install torch torchaudio
  echo "⬇️  Memasang torchcodec (CUDA) ..."
  python -m pip install torchcodec
else
  echo "⬇️  Memasang PyTorch (CPU-only) — unduhan besar, mohon sabar ..."
  python -m pip install torch torchaudio --index-url "$CPU_INDEX"
  echo "⬇️  Memasang torchcodec (CPU-only) ..."
  python -m pip install torchcodec --index-url "$CPU_INDEX"
  # Bersihkan paket NVIDIA yang mungkin tertinggal dari pemasangan lama.
  STALE="$(pip list 2>/dev/null | awk '/^nvidia-/{print $1}')"
  if [ -n "$STALE" ]; then
    echo "🧹 Menghapus paket CUDA yang tidak terpakai ..."
    # shellcheck disable=SC2086
    pip uninstall -y $STALE >/dev/null 2>&1 || true
  fi
fi

# --------------------------------------------------------------------------- #
# Pasang Flask + Demucs (torch sudah tersedia, jadi tidak diunduh ulang)
# --------------------------------------------------------------------------- #
echo "⬇️  Memasang Flask + Demucs ..."
python -m pip install -r "$ROOT/tools/requirements.txt"

echo "🧠 Mengunduh model AI 'htdemucs' (sekali saja) ..."
python - <<'PY'
from demucs.pretrained import get_model
get_model("htdemucs")
print("Model htdemucs siap.")
PY

# --------------------------------------------------------------------------- #
# Verifikasi — peringatan saja, jangan gagalkan seluruh setup
# --------------------------------------------------------------------------- #
echo "🔍 Memverifikasi pemisahan & penyimpanan audio ..."
if python - <<'PY'
import sys, tempfile, pathlib
try:
    import torch, torchaudio, torchcodec  # noqa: F401
    from demucs.pretrained import get_model  # noqa: F401
    from demucs.audio import save_audio

    out = pathlib.Path(tempfile.mkdtemp()) / "check.wav"
    save_audio(torch.randn(2, 44100 * 2) * 0.1, out, 44100)
    assert out.exists() and out.stat().st_size > 1000
    print("   ✅ Pemisahan & penyimpanan berfungsi.")
except Exception as exc:  # noqa: BLE001
    print(f"   ⚠️  Verifikasi gagal: {exc}", file=sys.stderr)
    sys.exit(1)
PY
then
  :
else
  echo
  echo "⚠️  Verifikasi gagal, tetapi setup tetap dianggap selesai."
  echo "    Penyebab tersering: torchcodec tidak cocok dengan build torch."
  echo "    Coba paksa varian yang sesuai:"
  echo "       KARAOKE_TORCH=cpu bash tools/setup.sh"
  echo "       KARAOKE_TORCH=cuda bash tools/setup.sh"
fi

echo
echo "✅ Selesai!"
echo
echo "Sekarang jalankan server dengan:"
echo "   bash server/run.sh"
echo
echo "Lalu buka:  http://localhost:5000"
