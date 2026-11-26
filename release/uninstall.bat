@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Go cai dat (giu lai du lieu volume)
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [LOI] Docker Desktop chua chay.
    pause
    exit /b 1
)

if /I "%~1"=="/y" goto DO_UNINSTALL
set /p "CONFIRM=Ban co chac muon go toan bo container va image (du lieu volume van duoc giu)? [y/N]: "
if /I not "%CONFIRM%"=="y" (
    echo Da huy thao tac go cai dat.
    pause
    exit /b 0
)

:DO_UNINSTALL
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -like '*app.workspaces.companion*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

echo Dang go toan bo container, network va image (KHONG xoa volume)...
docker compose down --rmi all --remove-orphans
if errorlevel 1 (
    echo [LOI] Xay ra loi khi go container/image.
    pause
    exit /b 1
)

if exist "%LOCALAPPDATA%\OfficeAgentWorkspace\bridge_runtime" rmdir /s /q "%LOCALAPPDATA%\OfficeAgentWorkspace\bridge_runtime"

echo.
echo [THANH CONG] Da go toan bo container va image.
echo Cac volume du lieu (ttnm-office-agent_storage, ttnm-office-agent_pgdata) van duoc GIU LAI.
echo Neu muon xoa vinh vien ca du lieu, chay thu cong:
echo   docker volume rm ttnm-office-agent_storage ttnm-office-agent_pgdata
pause
