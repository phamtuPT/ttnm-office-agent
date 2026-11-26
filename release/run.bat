@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   Office Agent - Starting System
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

set "APP_PORT=3001"
if exist ".env" (
    for /f "tokens=1,2 delims==" %%A in ('findstr /B "APP_PORT=" ".env"') do set "APP_PORT=%%B"
)

call :FIND_PYTHON
if not defined HOST_PYTHON (
    where winget >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Python with Tkinter was not found. Installing Python 3.12 via winget for Windows folder selection...
        winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements --silent
        call :FIND_PYTHON
    )
)
if not defined HOST_PYTHON (
    echo [ERROR] Python 3 with Tkinter on Windows is required to open the local folder picker.
    echo Please install Python from https://www.python.org/downloads/ ^(keep the tcl/tk option enabled^) and run run.bat again.
    pause
    exit /b 1
)

for /f "usebackq delims=" %%W in (`powershell -NoProfile -Command "$p=$env:HOST_PYTHON; $w=Join-Path (Split-Path $p) 'pythonw.exe'; if (Test-Path $w) { $w } else { $p }"`) do set "HOST_PYTHONW=%%W"

powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -like '*app.workspaces.companion*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

for /f "usebackq delims=" %%K in (`powershell -NoProfile -Command "[Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')"`) do set "WORKSPACE_BRIDGE_KEY=%%K"
for /f "usebackq delims=" %%B in (`powershell -NoProfile -Command "$l=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0); $l.Start(); try { $l.LocalEndpoint.Port } finally { $l.Stop() }"`) do set "WORKSPACE_BRIDGE_PORT=%%B"

echo [1/4] Starting containers ^(pulling :latest from Docker Hub if not present locally^)...
docker compose up -d --pull missing
if errorlevel 1 (
    echo [ERROR] Failed to start the system.
    pause
    exit /b 1
)

docker compose restart frontend >nul 2>&1

echo [2/4] Preparing Windows folder-picker bridge...
set "BRIDGE_DIR=%LOCALAPPDATA%\OfficeAgentWorkspace\bridge_runtime"
if exist "%BRIDGE_DIR%\app\workspaces" rmdir /s /q "%BRIDGE_DIR%\app\workspaces"
if not exist "%BRIDGE_DIR%\app" mkdir "%BRIDGE_DIR%\app"
docker compose cp backend:/app/app/workspaces "%BRIDGE_DIR%\app" >nul
if errorlevel 1 (
    echo [ERROR] Failed to copy workspace module from the backend container.
    pause
    exit /b 1
)
type nul > "%BRIDGE_DIR%\app\__init__.py"

echo [3/4] Starting Windows folder-picker service...
powershell -NoProfile -Command "$arg = @{ FilePath = $env:HOST_PYTHONW; ArgumentList = '-m','app.workspaces.companion'; WorkingDirectory = $env:BRIDGE_DIR }; if ([IO.Path]::GetFileName($env:HOST_PYTHONW) -notlike 'pythonw*') { $arg.WindowStyle = 'Hidden' }; Start-Process @arg"

echo [4/4] Waiting for the system to be ready at http://127.0.0.1:%APP_PORT% ...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 90;$i++){ Start-Sleep -Seconds 1; try { $h=Invoke-RestMethod ('http://127.0.0.1:'+$env:APP_PORT+'/api/health') -TimeoutSec 2; $c=[Net.Sockets.TcpClient]::new(); try { $c.Connect('127.0.0.1',[int]$env:WORKSPACE_BRIDGE_PORT) } finally { $c.Dispose() }; if($h.ok){ $ok=$true; break } } catch {} }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [ERROR] System startup timed out or could not connect to the Windows folder-picker bridge.
    pause
    exit /b 1
)

start "" "http://127.0.0.1:%APP_PORT%"
echo.
echo [SUCCESS] Opened Office Agent in your browser at: http://127.0.0.1:%APP_PORT%
echo Please choose or create a workspace from a folder on your computer.
echo (Run stop.bat when you want to stop the system and folder-picker service.)
pause
exit /b 0

:FIND_PYTHON
set "HOST_PYTHON="
for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$cands = @('python','py') + @(Get-ChildItem (Join-Path $env:LocalAppData 'Programs\Python\Python3*\python.exe') -ErrorAction SilentlyContinue | ForEach-Object FullName) + @(Get-ChildItem (Join-Path $env:ProgramFiles 'Python3*\python.exe') -ErrorAction SilentlyContinue | ForEach-Object FullName); foreach ($c in $cands) { try { $out = & $c -c 'import sys, tkinter; print(sys.executable)' 2>$null; if ($LASTEXITCODE -eq 0 -and $out) { Write-Output ($out | Select-Object -First 1); break } } catch {} }" 2^>nul`) do (
    if not defined HOST_PYTHON set "HOST_PYTHON=%%P"
)
exit /b 0
