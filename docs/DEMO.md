# PayShield demo (Phase 4.5 page)

A minimal page that uses only the real API - upload an APK, watch the live scan
status, list scans, and open one to see its findings with a severity filter.

## Prerequisites

- Docker Desktop running (for the backend, worker, MobSF, Redis and PostgreSQL).
- `.env` in the repository root (copy `.env.example` and fill in random secrets).
- Node 22 and the frontend dependencies installed (`npm --prefix frontend install`
  with npm's cache and TEMP set to D:).

## Steps

1. Start the backend stack (from `D:\CoE Internship\PhonePe-Report\payshield`):

   ```powershell
   docker compose up -d
   ```

2. Start the frontend dev server with caches on D::

   ```powershell
   $root = "D:\CoE Internship\PhonePe-Report\payshield"
   $env:npm_config_cache = "$root\.cache\npm"
   $env:TEMP = "$root\.cache\tmp"
   $env:TMP = $env:TEMP
   npm --prefix frontend run dev
   ```

3. Open `http://localhost:5173` (CORS on the API allows exactly this origin).

4. Upload an authorised APK (for example `D:\authorised-apks\OVAA-1.0.0-app-debug.apk`).

5. Watch the "Selected scan" panel: the status moves Queued -> Validating ->
   Scanning -> Processing findings -> Completed (or Failed), refreshing every 3 s.

6. Open a scan from the "Scans" table and filter the findings by severity.

## Screenshot list for the presentation

1. Upload form with a chosen APK.
2. Selected scan panel showing `Completed` and the real SHA-256.
3. Scans table with several real scans.
4. Findings table with "All" selected (severity chips).
5. Findings table filtered to "High".
6. Optional: the `409` duplicate message after re-uploading the same APK.

All data on the page comes from the API; nothing is mocked or hardcoded.
