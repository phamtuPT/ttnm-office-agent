@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Stop Containers
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker Desktop is not running.
    pause
    exit /b 1
)

powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -like '*app.workspaces.companion*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

docker compose stop
if errorlevel 1 (
    echo [ERROR] Failed to stop containers.
    pause
    exit /b 1
)

echo.
echo [SUCCESS] Stopped all containers and the folder-picker service. Your data is safely preserved.
pause
