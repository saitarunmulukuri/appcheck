# PayShield demo (mobile-first page)

A responsive page that uses only the real API: upload an APK, watch the live scan
progress, list scans, open one for its indicative risk level, severity counts and
findings with a severity filter, and a print-friendly report view.

## Prerequisites

- Docker Desktop running with the payshield stack up: `docker compose up -d`
- `.env` present (copy `.env.example` and fill in random secrets)
- Node 22 and frontend dependencies installed with the npm cache and TEMP on D:

## Steps to open it on a phone (same Wi-Fi)

1. Connect the phone and the PC to the same network. Use the phone's hotspot if you
   are on college Wi-Fi, since campus networks often block device-to-device traffic.
2. Find the PC's IPv4 address: run `ipconfig` and note `IPv4 Address` (e.g. `192.168.43.12`).
3. Start the frontend:

   ```powershell
   $root = "D:\CoE Internship\PhonePe-Report\payshield"
   $env:npm_config_cache = "$root\.cache\npm"
   $env:TEMP = "$root\.cache\tmp"
   $env:TMP = $env:TEMP
   npm --prefix frontend run dev
   ```

   Vite listens on all interfaces (`host: true`) on port 5173 and proxies `/api`
   and `/health` to `http://127.0.0.1:8000`, so the browser only talks to one origin.
   Backend, MobSF, Redis and PostgreSQL ports are never published to the network.
4. When Windows Firewall asks, allow Node.js on **private networks only**.
5. On the phone open `http://<PC-IP>:5173`.

Warnings: there is no login yet, so anyone on the network can use the page while it
runs - use your own hotspot or a trusted network and stop the dev server afterwards.
Upload only APKs you are authorised to analyse. Keep the PC awake and Docker running.

## Android APK (Capacitor)

The frontend is wrapped with Capacitor (`frontend/capacitor.config.ts`, app id
`com.payshield.app`). The Android project lives in `frontend/android/`.

### Local-only demo over USB (no tunnel, no Vercel)

The committed `capacitor.config.ts` points the WebView at `http://localhost:5173`
(`server.url`, cleartext) and relies on `adb reverse`, so the phone and PC need no
shared Wi-Fi and no IP address:

```powershell
# 1. Phone connected by USB with USB debugging enabled
adb devices                      # must list your phone
adb reverse tcp:5173 tcp:5173     # phone's localhost:5173 -> PC dev server

# 2. Dev server running on the PC (proxies /api to the backend)
npm --prefix frontend run dev -- --host

# 3. Build and install the APK
cd frontend
npx cap sync android
cd android
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.16.8-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleDebug --no-daemon
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

The APK is written to `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.
The `adb reverse` mapping lasts until the phone is unplugged or adb restarts.

Important: the bundled APK has no Vite proxy, so without `adb reverse` (or a
`VITE_API_BASE` pointing at a reachable backend) its `/api` calls cannot work.

## Screens to screenshot for the presentation

1. **Upload** - the "Upload APK for Analysis" card with the dashed drop area, a chosen
   APK's real name and size and the "Ready to analyse" tag, plus the note with the real
   limit ("Static analysis only. Max 300 MiB").
2. **Scan progress** - status badge and the vertical step list while a scan runs
   (Queued/Validating ticked, Scanning with the spinner) and after it completes.
3. **Results (phone)** - the "<level> risk (indicative)" badge, the five severity
   count tiles and finding cards with severity tag, title and recommended fix.
4. **Findings filtered** - the severity chips with real counts, one severity selected.
5. **Desktop dashboard** - header bar, Dashboard/Scans tabs, stat cards (total scans,
   recent scans, severity counts) and the findings table with all six columns.
6. **Search** - the findings table filtered by a search term.
7. **Report view** - the print-friendly report (use Export Report), including the
   limitations section.
8. Optional: the same page on the phone at 360 px width.
