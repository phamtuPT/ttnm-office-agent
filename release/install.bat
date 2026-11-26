@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Cai dat / Cap nhat (Docker Hub)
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
        for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$c='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; -join (1..24 | ForEach-Object { $c[(Get-Random -Max $c.Length)] })"`) do set "GEN_PASS=%%P"
        if defined GEN_PASS (
            powershell -NoProfile -Command "(Get-Content '.env') -replace 'POSTGRES_PASSWORD=officeagent2026', ('POSTGRES_PASSWORD=' + $env:GEN_PASS) | Set-Content '.env' -Encoding ASCII" >nul 2>&1
        )
        echo [INFO] Da tao tep .env mac dinh tu .env.example.
    )
)

set "APP_PORT=3001"
if exist ".env" (
    for /f "tokens=1,2 delims==" %%A in ('findstr /B "APP_PORT=" ".env"') do set "APP_PORT=%%B"
)

echo [1/2] Dang keo cac image phien ban moi nhat tu Docker Hub...
docker compose pull
if errorlevel 1 (
    echo [LOI] Khong keo duoc image tu Docker Hub. Hay kiem tra ket noi mang.
    pause
    exit /b 1
)

echo [2/2] Dang khoi dong cac container...
docker compose up -d
if errorlevel 1 (
    echo [LOI] Khong khoi dong duoc container.
    pause
    exit /b 1
)

echo.
echo [THANH CONG] He thong da san sang tai: http://127.0.0.1:%APP_PORT%
echo Ban co the mo trinh duyet vao dia chi tren va bam nut Cai dat de nhap API key / chon model.
pause
