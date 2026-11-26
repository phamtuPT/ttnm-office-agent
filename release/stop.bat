@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Dung cac container
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [LOI] Docker Desktop chua chay.
    pause
    exit /b 1
)

powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -like '*app.workspaces.companion*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

docker compose stop
if errorlevel 1 (
    echo [LOI] Khong dung duoc cac container.
    pause
    exit /b 1
)

echo.
echo [THANH CONG] Da dung toan bo container va dich vu chon thu muc. Du lieu van duoc giu an toan.
pause
