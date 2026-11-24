# Run in the signed-in Windows desktop session with Docker Desktop running.
param([string]$Python = "python")
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    & $Python -c "import tkinter"
    if ($LASTEXITCODE) { throw "Python with Tkinter is required." }
    if (!(Test-Path .env)) { throw "Create .env from .env.example and set POSTGRES_PASSWORD." }
    $env:WORKSPACE_BRIDGE_KEY = [Guid]::NewGuid().ToString("N") + [Guid]::NewGuid().ToString("N")
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { $env:WORKSPACE_BRIDGE_PORT = [string]$listener.LocalEndpoint.Port }
    finally { $listener.Stop() }
    docker compose -f docker-compose.yml -f docker-compose.windows.yml up -d --build
    if ($LASTEXITCODE) { throw "Docker Compose failed." }
    Set-Location backend
    Write-Host "Open http://127.0.0.1:3001 and keep this window open while using workspaces."
    & $Python -m app.workspaces.companion
} finally {
    Remove-Item Env:WORKSPACE_BRIDGE_PORT -ErrorAction SilentlyContinue
    Remove-Item Env:WORKSPACE_BRIDGE_KEY -ErrorAction SilentlyContinue
    Pop-Location
}
