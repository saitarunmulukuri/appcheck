<#
.SYNOPSIS
  Start the local AppCheck stack on this Windows host.

.DESCRIPTION
  Starts whichever of these is not already listening:
    - MobSF on 127.0.0.1:8008 (native install under .cache/mobsf)
    - the FastAPI backend on 127.0.0.1:8010 (SQLite + SYNC_FALLBACK)
    - the Vite dev server on 127.0.0.1:5173 (proxying /api to the backend)

  Keys are read from .env at runtime and are never printed.

.EXAMPLE
  .\scripts\start-local.ps1
#>
param(
  [switch]$NoMobsf,
  [switch]$NoFrontend
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $root '.cache'
$live = Join-Path $cache 'live'
New-Item -ItemType Directory -Force -Path $live | Out-Null

function Get-EnvValue([string]$name) {
  $line = Get-Content (Join-Path $root '.env') -ErrorAction SilentlyContinue |
    Where-Object { $_ -match "^\s*$([regex]::Escape($name))\s*=" } |
    Select-Object -Last 1
  if (-not $line) {
    return ''
  }
  return ($line -replace '^\s*[^=]+=\s*', '').Trim().Trim('"').Trim("'")
}

function Test-Port([int]$port) {
  return $null -ne (
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1
  )
}

function Wait-Port([int]$port, [int]$seconds = 45) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Port $port) {
      return
    }
    Start-Sleep -Milliseconds 500
  }
  throw "The service on port $port did not start in time."
}

$apiKey = Get-EnvValue 'APPCHECK_API_KEY'
if (-not $apiKey) {
  $apiKey = Get-EnvValue 'PAYSHIELD_API_KEY'
}
$mobsfKey = Get-EnvValue 'MOBSF_API_KEY'
$mobsfPy = Join-Path $cache 'mobsf\python312\python.exe'
$mobsfSrc = Join-Path $cache 'mobsf\Mobile-Security-Framework-MobSF-4.7.1'
$venvPy = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPy)) {
  $venvPy = Join-Path $cache 'venv\Scripts\python.exe'
}

if (-not $NoMobsf -and -not (Test-Port 8008)) {
  if ((Test-Path $mobsfPy) -and (Test-Path $mobsfSrc)) {
    $env:MOBSF_HOME_DIR = Join-Path $cache 'mobsf\home'
    $env:MOBSF_API_KEY = $mobsfKey
    Start-Process -FilePath $mobsfPy `
      -ArgumentList '-m', 'waitress', '--listen=127.0.0.1:8008', '--threads=10', '--channel-timeout=3600', 'mobsf.MobSF.wsgi:application' `
      -WorkingDirectory $mobsfSrc `
      -RedirectStandardOutput (Join-Path $live 'mobsf.out.log') `
      -RedirectStandardError (Join-Path $live 'mobsf.err.log') `
      -WindowStyle Hidden
    Wait-Port 8008
    Write-Host 'MobSF started on http://127.0.0.1:8008'
  } else {
    Write-Warning 'MobSF install not found under .cache\mobsf - APK scans will be unavailable.'
  }
}

if (-not (Test-Port 8010)) {
  $env:DATABASE_URL = 'sqlite:///' + ((Join-Path $live 'db\appcheck.db') -replace '\\', '/')
  $env:APPCHECK_API_KEY = $apiKey
  $env:SYNC_FALLBACK = 'true'
  $env:UPLOAD_DIR = (Join-Path $live 'uploads')
  $env:REPORTS_DIR = (Join-Path $live 'reports')
  $dbDirectory = Join-Path $live 'db'
  New-Item -ItemType Directory -Force -Path $dbDirectory | Out-Null
  if (-not (Test-Path (Join-Path $dbDirectory 'appcheck.db'))) {
    Push-Location (Join-Path $root 'backend')
    try {
      & $venvPy -m alembic upgrade head
      if ($LASTEXITCODE -ne 0) { throw 'Could not initialise the local database.' }
    } finally {
      Pop-Location
    }
  }
  $env:MOBSF_BASE_URL = 'http://127.0.0.1:8008'
  $env:MOBSF_API_KEY = $mobsfKey
  $env:CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
  Start-Process -FilePath $venvPy `
    -ArgumentList '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8010' `
    -WorkingDirectory (Join-Path $root 'backend') `
    -RedirectStandardOutput (Join-Path $live 'uvicorn.out.log') `
    -RedirectStandardError (Join-Path $live 'uvicorn.err.log') `
    -WindowStyle Hidden
  Wait-Port 8010
  Write-Host 'API started on http://127.0.0.1:8010'
}

if (-not $NoFrontend -and -not (Test-Port 5173)) {
  $env:APPCHECK_API_PROXY = 'http://127.0.0.1:8010'
  Start-Process -FilePath 'npm.cmd' `
    -ArgumentList 'run', 'dev' `
    -WorkingDirectory (Join-Path $root 'frontend') `
    -RedirectStandardOutput (Join-Path $live 'vite.out.log') `
    -RedirectStandardError (Join-Path $live 'vite.err.log') `
    -WindowStyle Hidden
  Wait-Port 5173
  Write-Host 'Web UI started on http://127.0.0.1:5173'
}

Write-Host ''
Write-Host 'AppCheck local stack'
Write-Host '  Web UI: http://127.0.0.1:5173'
Write-Host '  API:    http://127.0.0.1:8010  (docs at /docs)'
Write-Host '  MobSF:  http://127.0.0.1:8008  (local only, never exposed)'
Write-Host '  Logs:   .cache\live\*.log'
