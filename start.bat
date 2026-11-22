@echo off
setlocal
chcp 65001 >nul

rem =========================================================================
rem  Karaoke Studio - Mode Cepat (tanpa instalasi apa pun).
rem  Menjalankan server web statis lalu membuka browser.
rem
rem     start.bat          (port default 8000)
rem     start.bat 8080     (pakai port lain)
rem =========================================================================

cd /d "%~dp0"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo ❌ python tidak ditemukan. Pasang Python dulu dari python.org
  echo    ^(centang "Add Python to PATH" saat memasang^).
  exit /b 1
)

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8000"

echo 🎤 Karaoke Studio - Mode Cepat
echo    Buka: http://localhost:%PORT%
echo    Tekan Ctrl+C untuk berhenti.
start "" http://localhost:%PORT%
%PY% -m http.server %PORT%

endlocal
