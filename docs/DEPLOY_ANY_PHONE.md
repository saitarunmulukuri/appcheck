# Running AppCheck on Any Android Phone (No Laptop / No USB)

AppCheck uses three server-side static analysis engines (**MobSF**, **Androguard**, and **Quark Engine**) that require Linux tooling and roughly **4–8 GB RAM** for real Play Store APKs. Those engines cannot run directly inside an Android phone, so there are **three supported modes**:

| Mode | Laptop required? | USB required? | Engines available |
| --- | --- | --- | --- |
| **On-device Local Review** | No | No | Instant manifest, permissions, exported components, SDK & signer check (built into the APK) |
| **Cloud VPS (HTTPS)** | **No (24/7)** | **No** | **All 3 engines** (MobSF + Androguard + Quark) on **any Android phone** over Wi-Fi / 4G / 5G |
| **Cloudflare Quick Tunnel (Demo)** | Yes (running Docker) | **No** | **All 3 engines** on **any Android phone** without USB or ADB |

---

## Option 1 — 24/7 Standalone Cloud Setup (Recommended for Internship Demo)

### Step 0: Push your latest code to GitHub (one time, from your laptop)
Commit and push your local AppCheck changes so the cloud server can clone and later pull updates:
```powershell
git status
git add .
git commit -m "AppCheck three-engine analysis and standalone Android deployment"
git push
```
*(Double-check `.env` is NOT staged — it is gitignored.)*

### Step 1: Create a free/cheap Linux server (VPS)
Provision an **Ubuntu 22.04/24.04** server with **at least 8 GB RAM and 2+ vCPUs**:
- **Free option:** Oracle Cloud **Always Free Ampere A1** (up to 4 OCPUs / 24 GB RAM).
- **Paid option:** Any 8 GB RAM VPS from Hetzner, DigitalOcean, Linode, or AWS.

Open inbound TCP ports **22**, **80**, and **443** in the cloud firewall.

### Step 2: Get a free domain name
Create a free hostname on [DuckDNS](https://www.duckdns.org) (e.g. `my-appcheck.duckdns.org`) and point it to your VPS **public IP address** (DNS `A` record).

### Step 3: Run the one-command setup on the server
SSH into your VPS and run:
```bash
git clone https://github.com/saitarunmulukuri/appcheck.git appcheck
cd appcheck
chmod +x deploy/setup.sh deploy/update.sh
./deploy/setup.sh my-appcheck.duckdns.org
```
This script automatically:
- Installs Docker (if missing).
- Generates `.env` with strong random secrets (`chmod 600 .env`) — never committed to git.
- Builds `appcheck-backend:dev` (with **Androguard**, **Quark Engine**, and **Quark rules**).
- Starts **PostgreSQL**, **Redis**, **MobSF**, **Backend**, **Worker**, and **Caddy** (automatic Let's Encrypt HTTPS).
- Verifies `https://my-appcheck.duckdns.org/health/ready`.

To see your API key to paste into the phone app (run on the server):
```bash
grep '^APPCHECK_API_KEY=' .env
```

### Step 4: Build your shareable Android APK (one time, on your laptop)
```powershell
cd android-native
.\gradlew.bat assembleDebug -PappcheckOrigin=https://my-appcheck.duckdns.org
```
Share `android-native\app\build\outputs\apk\debug\app-debug.apk` with any **Android 11+ (API 30+)** phone.
- **No laptop needed.**
- **No USB cable needed.**
- **No `adb reverse` needed.**
- Users enter the `APPCHECK_API_KEY` when prompted (or you can add proper user login in a future phase).

---

## How to Update AppCheck Later

What you do depends on **what** you changed:

### 1. Backend / scanners / scoring / bug fixes (server only)
1. Push your changes from your laptop: `git add . && git commit -m "..." && git push`
2. SSH into your VPS and run **one command**:
   ```bash
   cd ~/appcheck
   ./deploy/update.sh
   ```
   - Database migrations (`alembic upgrade head`) run **automatically** when the backend restarts.
   - All existing scans, PostgreSQL data, reports, and `.env` secrets are **preserved** (never deleted).
   - **Phones do NOT need to reinstall the APK** for backend updates!

### 2. Mobile UI / React / Android Java changes
Because the Android APK bundles the mobile web UI inside itself:
1. Increase `versionCode` by `1` (e.g. `7` → `8`) and optionally `versionName` in `android-native/app/build.gradle`.
2. Rebuild the APK:
   ```powershell
   cd android-native
   .\gradlew.bat assembleDebug -PappcheckOrigin=https://my-appcheck.duckdns.org
   ```
3. Install/share the new `app-debug.apk` on phones — it upgrades right over the old version without losing saved settings.

### 3. Update Quark Engine rules later
On the VPS, rebuild the backend image without cache and restart:
```bash
cd ~/appcheck
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml build --no-cache backend
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d
```

---

## Option B — Zero-Cost Instant Demo (No USB, PC running Docker)

If you don't have a VPS yet and want to test from any phone over Wi-Fi / 4G / 5G right now:
1. Keep Docker Desktop running on your PC (`docker compose up -d`).
2. Install `cloudflared` (one time): `winget install Cloudflare.cloudflared`
3. Run:
   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8000
   ```
4. Copy the printed `https://<random>.trycloudflare.com` URL.
5. In the **AppCheck Android app**, open any app report → tap **Server URL** → paste that HTTPS URL → tap **Connect** → enter your `APPCHECK_API_KEY`.

> **Security note:** Never commit `.env` or hardcode `APPCHECK_API_KEY` inside a publicly shared APK. Both options enforce HTTPS; the Android WebView refuses plain `http://` LAN addresses and only permits `https://` or `http://127.0.0.1:<port>`.
