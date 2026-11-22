@echo off
setlocal
chcp 65001 >nul

rem =========================================================================
rem  Jalankan server Karaoke Studio (mode AI) - versi Windows.
rem     server\run.bat
rem =========================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI"
set "VENV=%ROOT%\.venv"

if not exist "%VENV%\Scripts\activate.bat" (
  echo ❌ Virtual environment belum ada.
  echo    Jalankan dulu:  tools\setup.bat
  exit /b 1
)

call "%VENV%\Scripts\activate.bat"

if "%PORT%"=="" set "PORT=5000"
echo 🎤 Karaoke Studio berjalan di http://localhost:%PORT%
start "" http://localhost:%PORT%
python "%ROOT%\server\app.py"

endlocal
