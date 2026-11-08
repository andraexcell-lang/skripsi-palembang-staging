@echo off
setlocal enabledelayedexpansion
title Skripsi Palembang Staging - Launcher
color 0b
cd /d "%~dp0"

echo ============================================================
echo   SKRIPSI PALEMBANG (STAGING)
echo   Frontend : http://localhost:3000
echo   Backend  : http://localhost:5000
echo ============================================================
echo.

REM ---------------------------------------------------------- 1. cek Node.js
set "NODE_OK="
where node >nul 2>nul && set "NODE_OK=1"
if not defined NODE_OK (
    echo [X] Node.js tidak ditemukan di PATH.
    echo     Install Node.js 22 LTS dari https://nodejs.org lalu ulangi.
    echo.
    pause
    exit /b 1
)
set "NODEV="
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODEV=%%v"
where npm >nul 2>nul || (
    echo [X] npm tidak ditemukan di PATH.
    pause
    exit /b 1
)
echo [OK] Node.js %NODEV%
echo.

REM ------------------------------------------------------- 2. siapkan berkas env
echo [..] Menyiapkan berkas env ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_siapkan_env_staging.ps1" -Root "%~dp0."
echo.

REM ------------------------------------------------------------- 3. dependensi
if not exist "backend\node_modules" (
    echo [..] Memasang dependensi backend ^(npm install^) ...
    pushd "%~dp0backend"
    call npm install
    popd
    if errorlevel 1 (
        echo [X] npm install backend gagal.
        pause
        exit /b 1
    )
) else (
    echo [OK] backend\node_modules ada
)

if not exist "frontend\node_modules" (
    echo [..] Memasang dependensi frontend ^(npm install^) ...
    pushd "%~dp0frontend"
    call npm install
    popd
    if errorlevel 1 (
        echo [X] npm install frontend gagal.
        pause
        exit /b 1
    )
) else (
    echo [OK] frontend\node_modules ada
)
echo.

REM --------------------------------------------------------- 4. backend (5000)
call :port_up 5000
if "!PORTUP!"=="1" (
    echo [..] Port 5000 sudah aktif ^-^> backend dilewati.
) else (
    echo [..] Menyalakan backend Express di port 5000 ...
    start "Skripsi Palembang Backend 5000" /min /d "%~dp0backend" cmd /c "npm run dev"
    call :wait_http "http://127.0.0.1:5000/health" 120
    if "!HTTPOK!"=="1" (
        echo [OK] Backend 5000 siap.
    ) else (
        echo [!] Backend 5000 belum merespons. Cek jendela "Skripsi Palembang Backend 5000".
    )
)
echo.

REM -------------------------------------------------------- 5. frontend (3000)
call :port_up 3000
if "!PORTUP!"=="1" (
    echo [..] Port 3000 sudah aktif ^-^> frontend dilewati.
) else (
    echo [..] Menyalakan frontend Next.js di port 3000 ...
    start "Skripsi Palembang Frontend 3000" /min /d "%~dp0frontend" cmd /c "npm run dev -- -p 3000"
    call :wait_http "http://127.0.0.1:3000" 240
    if "!HTTPOK!"=="1" (
        echo [OK] Frontend 3000 siap.
    ) else (
        echo [!] Frontend 3000 belum merespons. Cek jendela "Skripsi Palembang Frontend 3000".
    )
)
echo.

echo Membuka browser ...
start "" "http://localhost:3000"
echo.
echo ============================================================
echo  Frontend : http://localhost:3000
echo  Backend  : http://localhost:5000
echo  Health   : http://localhost:5000/health
echo.
echo  Catatan:
echo   - Backend butuh GEMINI_API_KEY di backend\.env untuk fitur AI.
echo   - Redis tidak dipakai (queue di proyek ini berupa stub).
echo.
echo  Menghentikan: tutup jendela minimized
echo  "Skripsi Palembang Backend 5000" dan "Skripsi Palembang Frontend 3000".
echo ============================================================
echo.
pause
exit /b 0

REM ============================================================ subrutin
:port_up
set "PORTUP=0"
for /f "delims=" %%L in ('netstat -an ^| findstr /C:":%~1 " ^| findstr /C:"LISTENING"') do set "PORTUP=1"
exit /b 0

:wait_http
set "HTTPOK=0"
set /a _tries=0
:wait_http_loop
powershell -NoProfile -Command "try{$r=[Net.WebRequest]::Create('%~1');$r.Timeout=3000;$r.GetResponse().Close();exit 0}catch{exit 1}" >nul 2>nul
if not errorlevel 1 (
    set "HTTPOK=1"
    exit /b 0
)
set /a _tries+=1
if !_tries! geq %~2 exit /b 0
ping -n 2 127.0.0.1 >nul
goto :wait_http_loop
