@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul

rem =========================================================================
rem  Setup Mode AI Karaoke Studio (Demucs) - versi Windows
rem  Membuat virtual environment, memasang dependensi (CPU atau CUDA),
rem  dan mengunduh model AI. Jalankan sekali saja:
rem
rem     tools\setup.bat
rem
rem  Opsi:
rem     set KARAOKE_TORCH=cpu   ^&^& tools\setup.bat   (paksa versi CPU)
rem     set KARAOKE_TORCH=cuda  ^&^& tools\setup.bat   (paksa versi CUDA)
rem     (default: otomatis mendeteksi GPU NVIDIA)
rem =========================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI"
set "VENV=%ROOT%\.venv"
set "CPU_INDEX=https://download.pytorch.org/whl/cpu"

echo 🎤 Karaoke Studio - Setup Mode AI (Demucs)
echo -------------------------------------------

rem ---------------------------------------------------------------------
rem  Temukan Python
rem ---------------------------------------------------------------------
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo ❌ python tidak ditemukan. Pasang Python 3.10-3.12 dulu dari python.org
  echo    (centang "Add Python to PATH" saat memasang^).
  popd >nul 2>nul
  exit /b 1
)

for /f "delims=" %%v in ('%PY% -c "import sys;print(str(sys.version_info[0])+chr(46)+str(sys.version_info[1]))"') do set "PYVER=%%v"
echo 🐍 Python terdeteksi: %PYVER%
if not "%PYVER%"=="3.10" if not "%PYVER%"=="3.11" if not "%PYVER%"=="3.12" (
  echo ⚠️  Demucs diuji pada Python 3.10-3.12. Versi kamu ^(%PYVER%^) mungkin bermasalah.
  echo     Jika pemasangan gagal, pasang Python 3.11 lalu jalankan ulang script ini.
)

rem ---------------------------------------------------------------------
rem  Pilih varian PyTorch: CPU atau CUDA
rem ---------------------------------------------------------------------
set "FLAVOR=%KARAOKE_TORCH%"
if "%FLAVOR%"=="" set "FLAVOR=auto"
if /I not "%FLAVOR%"=="auto" goto :flavor_done
set "FLAVOR=cpu"
where nvidia-smi >nul 2>nul
if errorlevel 1 goto :flavor_done
nvidia-smi >nul 2>nul
if errorlevel 1 goto :flavor_done
set "FLAVOR=cuda"
:flavor_done

if /I "%FLAVOR%"=="cuda" (
  echo 🎮 GPU NVIDIA terdeteksi - memakai PyTorch versi CUDA ^(lebih cepat^).
) else (
  echo 💻 Tanpa GPU NVIDIA - memakai PyTorch versi CPU ^(hemat disk ±3 GB^).
)

rem ---------------------------------------------------------------------
rem  Virtual environment
rem ---------------------------------------------------------------------
if not exist "%VENV%\Scripts\activate.bat" (
  echo 📦 Membuat virtual environment di .venv ...
  %PY% -m venv "%VENV%"
)
call "%VENV%\Scripts\activate.bat"

echo ⬆️  Memperbarui pip ...
python -m pip install --upgrade pip >nul

rem ---------------------------------------------------------------------
rem  Pasang PyTorch + torchcodec dari index yang benar
rem ---------------------------------------------------------------------
if /I "%FLAVOR%"=="cuda" (
  echo ⬇️  Memasang PyTorch ^(CUDA^) - unduhan besar, mohon sabar ...
  python -m pip install torch torchaudio
  echo ⬇️  Memasang torchcodec ^(CUDA^) ...
  python -m pip install torchcodec
) else (
  echo ⬇️  Memasang PyTorch ^(CPU-only^) - unduhan besar, mohon sabar ...
  python -m pip install torch torchaudio --index-url %CPU_INDEX%
  echo ⬇️  Memasang torchcodec ^(CPU-only^) ...
  python -m pip install torchcodec --index-url %CPU_INDEX%
)

rem ---------------------------------------------------------------------
rem  Pasang Flask + Demucs (torch sudah tersedia, jadi tidak diunduh ulang)
rem ---------------------------------------------------------------------
echo ⬇️  Memasang Flask + Demucs ...
python -m pip install -r "%ROOT%\tools\requirements.txt"

rem ---------------------------------------------------------------------
rem  Cek ffmpeg (dibutuhkan untuk fitur "Proses dari YouTube")
rem ---------------------------------------------------------------------
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo ⚠️  ffmpeg tidak ditemukan - fitur "Proses dari YouTube" tidak akan aktif.
  echo     Pasang ffmpeg ^(mis. "winget install Gyan.FFmpeg"^) bila ingin mengunduh lagu dari YouTube.
) else (
  echo 🎬 Fitur YouTube siap ^(ffmpeg terdeteksi^).
)

echo 🧠 Mengunduh model AI 'htdemucs' ^(sekali saja^) ...
python -c "from demucs.pretrained import get_model; get_model('htdemucs'); print('Model htdemucs siap.')"

rem ---------------------------------------------------------------------
rem  Verifikasi - peringatan saja, jangan gagalkan seluruh setup
rem ---------------------------------------------------------------------
echo 🔍 Memverifikasi pemisahan ^& penyimpanan audio ...
python "%ROOT%\tools\verify_audio.py"
if errorlevel 1 (
  echo.
  echo ⚠️  Verifikasi gagal, tetapi setup tetap dianggap selesai.
  echo     Coba paksa varian PyTorch yang sesuai:
  echo        set KARAOKE_TORCH=cpu ^&^& tools\setup.bat
  echo        set KARAOKE_TORCH=cuda ^&^& tools\setup.bat
)

echo.
echo ✅ Selesai!
echo.
echo Sekarang jalankan server dengan:
echo    server\run.bat
echo.
echo Lalu buka:  http://localhost:5000

popd >nul 2>nul
endlocal
