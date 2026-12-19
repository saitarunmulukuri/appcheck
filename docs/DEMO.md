# PayShield demo (mobile-first page)

A minimal page that uses only the real API: upload an APK, watch the live scan
status, list scans, open one for its risk level, severity counts and findings with a
severity filter, and a print-friendly report view.

## Prerequisites

- Docker Desktop running with the payshield stack up:
  `docker compose up -d` (from the repository root)
- `.env` present (copy `.env.example` and fill in random secrets)
- Node 22 and frontend dependencies installed:
  `npm --prefix frontend install` with npm's cache and TEMP set to D:

## Steps to open it on a phone (same Wi-Fi)

1. Connect the phone and the PC to the same network. Use the phone's hotspot if you
   are on college Wi-Fi, since campus networks often block device-to-device traffic.
2. Find the PC's IPv4 address: run `ipconfig` and note the `IPv4 Address`
   (for example `192.168.43.12`).
3. Start the frontend:

   ```powershell
   $root = "D:\CoE Internship\PhonePe-Report\payshield"
   $env:npm_config_cache = "$root\.cache\npm"
   $env:TEMP = "$root\.cache\tmp"
   $env:TMP = $env:TEMP
   npm --prefix frontend run dev
   ```

   Vite listens on all interfaces (`host: true`) at port 5173 and proxies `/api`
   and `/health` to `http://127.0.0.1:8000`, so the browser only talks to one origin.
   The backend, MobSF, Redis and PostgreSQL ports are never published to the network.
4. When Windows Firewall asks, allow Node.js on **private networks only**.
5. On the phone's browser open `http://<PC-IP>:5173` (e.g. `http://192.168.43.12:5173`).

Warnings:

- There is no login yet: anyone on the network could use the page during the demo.
  Do this only on your own hotspot or a trusted network, and stop the dev server after.
- Upload only APKs you are authorised to analyse (for example
  `D:\authorised-apks\OVAA-1.0.0-app-debug.apk`).
- Keep the PC awake and Docker running, or the phone page stops working.

## Checking the layout without a phone

In Chrome open `http://localhost:5173`, press F12, enable the device toolbar and pick
a phone size (or set the width to 360 px). That catches most layout problems.

## Screenshot list for the presentation

1. Upload card with a chosen APK and the "Upload and scan" button.
2. Scan detail: status badge (`Completed`) and app metadata (version "unknown" is
   shown when MobSF reported none).
3. Scan detail: risk badge with "indicative risk level" and severity counts.
4. Scan detail: triggering findings list.
5. Findings: card view at 360 px width (phone layout).
6. Findings: table view at desktop width.
7. Findings filtered to "High".
8. Report view (print-friendly) with the limitations section.
9. Optional: the phone browser showing the page over the hotspot.
