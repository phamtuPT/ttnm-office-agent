@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Uninstall (keep data volumes)
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker Desktop is not running.
    pause
    exit /b 1
)

if /I "%~1"=="/y" goto DO_UNINSTALL
set /p "CONFIRM=Are you sure you want to remove all containers and images (data volumes will be kept)? [y/N]: "
if /I not "%CONFIRM%"=="y" (
    echo Uninstall cancelled.
    pause
    exit /b 0
)

:DO_UNINSTALL
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -like '*app.workspaces.companion*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

echo Removing all containers, networks, and images (keeping volumes)...
docker compose down --rmi all --remove-orphans
if errorlevel 1 (
    echo [ERROR] Failed to remove containers/images.
    pause
    exit /b 1
)

if exist "%LOCALAPPDATA%\OfficeAgentWorkspace\bridge_runtime" rmdir /s /q "%LOCALAPPDATA%\OfficeAgentWorkspace\bridge_runtime"

echo.
echo [SUCCESS] Removed all containers and images.
echo Data volumes (ttnm-office-agent_storage, ttnm-office-agent_pgdata) have been KEPT.
echo To permanently delete data as well, run manually:
echo   docker volume rm ttnm-office-agent_storage ttnm-office-agent_pgdata
pause
