<#
.SYNOPSIS
  Pull installed APKs from a USB-connected Android device and submit them to AppCheck.

.DESCRIPTION
  Lists every installed app on request; with -Package it pulls each chosen app's
  base APK via adb and uploads it to POST /api/v1/scans. Split installs are pulled
  as their base APK only and flagged, because AppCheck accepts single APKs.
  Only scan apps you are authorised to analyse.

.EXAMPLE
  .\pull-installed-apk.ps1 -List
.EXAMPLE
  .\pull-installed-apk.ps1 -Package com.example.app, oversecured.ovaa
#>
param(
  [string[]]$Package = @(),
  [switch]$List,
  [string]$ApiBase = 'http://127.0.0.1:8000',
  [string]$ApiKey = $(if ($env:APPCHECK_API_KEY) { $env:APPCHECK_API_KEY } else { $env:PAYSHIELD_API_KEY }),
  [string]$OutDir = "$PSScriptRoot\..\.cache\pulled-apks"
)

$ErrorActionPreference = 'Stop'

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) {
  $adb = 'adb'
}

$devices = & $adb devices | Select-String 'device$'
if (-not $devices) {
  throw 'No USB device: connect the phone with USB debugging enabled (adb devices must show "device").'
}

if ($List -or $Package.Count -eq 0) {
  Write-Output 'Third-party (user installed) apps:'
  & $adb shell pm list packages -3 | ForEach-Object { '  ' + ($_ -replace 'package:', '') }
  Write-Output ''
  Write-Output 'All apps, including system:'
  & $adb shell pm list packages | ForEach-Object { '  ' + ($_ -replace 'package:', '') }
  Write-Output ''
  Write-Output 'Nothing scanned. Pass -Package <names> to scan, e.g. -Package com.example.app'
  return
}

if (-not $ApiKey) {
  $envFile = Join-Path $PSScriptRoot '..\.env'
  if (Test-Path -LiteralPath $envFile) {
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^(APPCHECK_API_KEY|PAYSHIELD_API_KEY)=' } | Select-Object -First 1
    if ($line) { $ApiKey = ($line -replace '^(APPCHECK_API_KEY|PAYSHIELD_API_KEY)=', '').Trim().Trim('"').Trim("'") }
  }
}
if (-not $ApiKey) {
  throw 'No API key: set APPCHECK_API_KEY or pass -ApiKey.'
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

foreach ($name in $Package) {
  Write-Output "== $name =="
  $remotePaths = @(@(& $adb shell pm path $name 2>&1) | Where-Object { $_ -match '^package:' })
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
