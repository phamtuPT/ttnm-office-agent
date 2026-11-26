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

docker compose stop
if errorlevel 1 (
    echo [LOI] Khong dung duoc cac container.
    pause
    exit /b 1
)

echo.
echo [THANH CONG] Da dung toan bo container. Du lieu van duoc giu an toan.
pause
