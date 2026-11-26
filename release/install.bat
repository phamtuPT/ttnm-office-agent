@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Install / Update (Docker Hub)
echo ==================================================

docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker Desktop is not running or not installed.
    echo Please open Docker Desktop and try again.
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
        echo [INFO] Created default .env from .env.example.
    )
)

echo [1/2] Pulling latest images from Docker Hub...
docker compose pull
if errorlevel 1 (
    echo [ERROR] Failed to pull images from Docker Hub. Please check your internet connection.
    pause
    exit /b 1
)

echo [2/2] Starting the system and opening the browser...
call "%~dp0run.bat"
