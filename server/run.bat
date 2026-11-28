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

rem WinGet may install ffmpeg without adding its package bin folder to this process PATH.
if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe" set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*") do for /d %%V in ("%%~fD\ffmpeg-*") do if exist "%%~fV\bin\ffmpeg.exe" set "PATH=%%~fV\bin;%PATH%"
where ffmpeg >nul 2>nul
if errorlevel 1 echo ⚠️  ffmpeg tidak terdeteksi - fitur YouTube tidak akan aktif.

if "%PORT%"=="" set "PORT=5000"
echo 🎤 Karaoke Studio berjalan di http://localhost:%PORT%
start "" http://localhost:%PORT%
python "%ROOT%\server\app.py"

endlocal
