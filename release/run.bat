@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Khoi dong he thong
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [LOI] Docker Desktop chua chay hoac chua duoc cai dat.
    echo Hay mo Docker Desktop va thu lai.
    pause
    exit /b 1
)

if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [INFO] Da tao tep .env mac dinh tu .env.example.
    )
)

set "APP_PORT=3001"
if exist ".env" (
    for /f "tokens=1,2 delims==" %%A in ('findstr /B "APP_PORT=" ".env"') do set "APP_PORT=%%B"
)

echo Dang khoi dong container (tu dong keo ban :latest tu Docker Hub neu may chua co image)...
docker compose up -d --pull missing
if errorlevel 1 (
    echo [LOI] Khong khoi dong duoc he thong.
    pause
    exit /b 1
)

echo.
echo [THANH CONG] Office Agent dang chay tai: http://127.0.0.1:%APP_PORT%
pause
