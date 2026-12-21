<#
.SYNOPSIS
  Pull installed APKs from a USB-connected Android device and submit them to PayShield.

.DESCRIPTION
  For each package: `adb shell pm path` finds the base APK, `adb pull` copies it
  locally, then it is uploaded to POST /api/v1/scans. Split installs are pulled
  as their base APK only and flagged, because PayShield accepts single APKs.

.EXAMPLE
  .\pull-installed-apk.ps1 -Package com.example.app, oversecured.ovaa
#>
param(
  [Parameter(Mandatory = $true)][string[]]$Package,
  [string]$ApiBase = 'http://127.0.0.1:8000',
  [string]$ApiKey = $env:PAYSHIELD_API_KEY,
  [string]$OutDir = "$PSScriptRoot\..\.cache\pulled-apks"
)

$ErrorActionPreference = 'Stop'

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) {
  $adb = 'adb'
}

if (-not $ApiKey) {
  $envFile = Join-Path $PSScriptRoot '..\.env'
  if (Test-Path -LiteralPath $envFile) {
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^PAYSHIELD_API_KEY=' } | Select-Object -First 1
    if ($line) { $ApiKey = $line.Substring('PAYSHIELD_API_KEY='.Length) }
  }
}
if (-not $ApiKey) {
  throw 'No API key: set PAYSHIELD_API_KEY or pass -ApiKey.'
}

$devices = & $adb devices | Select-String 'device$'
if (-not $devices) {
  throw 'No USB device: connect the phone with USB debugging enabled (adb devices must show "device").'
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

foreach ($name in $Package) {
  Write-Output "== $name =="
  $remotePaths = @(& $adb shell pm path $name 2>&1) | Where-Object { $_ -match '^package:' }
  if (-not $remotePaths) {
    Write-Warning "$name is not installed on the device"
    continue
  }
  if ($remotePaths.Count -gt 1) {
    Write-Warning "$name is a split install ($($remotePaths.Count) APKs); pulling the base APK only."
  }
  $remote = $remotePaths[0] -replace '^package:', '' -replace "`r", ''
  $local = Join-Path $OutDir "$name.apk"
  & $adb pull $remote $local | Out-Null
  if (-not (Test-Path -LiteralPath $local)) {
    Write-Warning "Could not pull $name"
    continue
  }
  $response = curl.exe -s -m 120 -H "X-API-Key: $ApiKey" -F "file=@$local;filename=$name.apk" "$ApiBase/api/v1/scans"
  Write-Output $response
}
