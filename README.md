# AppCheck

**A Mobile Application Security & Inspection Tool**

AppCheck is a general-purpose Android APK security analysis platform. Users upload an authorised Android `.apk` (or select an eligible standalone installed build via the native Android client), and AppCheck validates the archive, calculates its SHA-256 digest, runs independent static security analysis across **MobSF**, **Androguard**, and **Quark Engine**, normalises and deduplicates findings into a unified schema, correlates evidence-backed finding relationships, computes a deterministic security score (0–100, Grade A–F) excluding permission declarations, evaluates OWASP MASVS security rules, and presents scan history, relationship graphs, and printable security reports.

Results are indicative only. AppCheck never executes an uploaded APK and never claims that an application is secure.

---

## 1. Project Objective

- Provide a unified, general-purpose Android APK security inspection workflow using three independent static engines (`MobSF`, `Androguard`, and `Quark Engine`).
- Maintain clean separation between the React web UI, FastAPI backend, background scan worker, analysis engines, and native Android client (`android-native/`).
- Isolate failures per engine so partial results remain available whenever at least one engine succeeds, with explicit scan completeness indicators.

## 2. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, TypeScript 5.7, Tailwind CSS 3, `@xyflow/react`, Vitest, React Testing Library |
| **Backend** | Python 3.12, FastAPI 0.115, Pydantic Settings 2.7, SQLAlchemy 2.0, Alembic 1.14, httpx, RQ 2.1 |
| **Static Scanners** | MobSF v4.7.1 (REST API), Androguard 4.1.4 (APK/Manifest/DEX), Quark Engine 26.12.1 + `dextrace` (Behaviour rules) |
| **Queue & Cache** | Redis 7.4.2 + RQ (`appcheck` queue; optional `SYNC_FALLBACK` for single-process environments) |
| **Database** | PostgreSQL 16 (production / Docker Compose), SQLite with WAL mode (local development & unit tests) |
| **Android Client** | Native Java WebView shell (`android-native/`, Android SDK 35, minSdk 30, `androidx.webkit`) |
| **Containerisation** | Docker & Docker Compose |

## 3. Architecture Overview

```text
Browser / Android Client (React + Vite)
   │  HTTPS / X-API-Key
   ▼
FastAPI Backend (backend/app/main.py)
   ├── APK validation & SHA-256 storage (services/apk_validation.py, services/storage.py)
   ├── PostgreSQL / SQLite (scans, scan_engines, findings, scan_permissions, finding_relationships)
   ├── Redis + RQ Queue ("appcheck") ──► Orchestrator (services/orchestrator.py)
   │                                           ├──► MobSF v4.7.1 (REST API)
   │                                           ├──► Androguard 4.1.4 (Manifest / DEX / Permissions)
   │                                           └──► Quark Engine 26.12.1 (Behaviour rule runner)
   └── Normaliser, Deduplication, Correlation Graph & Scoring ◄──┘
```

See [docs/APP_ARCHITECTURE.md](docs/APP_ARCHITECTURE.md), [docs/SCANNING_ARCHITECTURE.md](docs/SCANNING_ARCHITECTURE.md), [docs/ENGINE_INTEGRATION.md](docs/ENGINE_INTEGRATION.md), [docs/FINDING_SCHEMA.md](docs/FINDING_SCHEMA.md), [docs/RISK_SCORING.md](docs/RISK_SCORING.md), and [docs/TESTING_RESULTS.md](docs/TESTING_RESULTS.md).

### Repository Layout

```text
android-native/     Canonical Android client (bundles frontend/dist, native APK/app pickers)
backend/            FastAPI API, Alembic migrations, RQ worker, scanner adapters, pytest suite
docs/               Phase 1 audit, architecture docs, historical phase notes
download-site/      Static download page (carries legacy 0.3.0 demo APK artifact)
frontend/           React + Vite + TypeScript + Tailwind web UI and Vitest suite
scripts/            Local dev launcher, ADB APK pull helper, read-only MobSF probe
docker-compose.yml  Full stack: backend, worker, MobSF, Redis, PostgreSQL
render.yaml         Render deployment blueprint (API + worker + managed DB/KV)
.env.example        Environment template (copy to .env; never commit .env)
```

## 4. Prerequisites

- **Docker Compose stack:** Docker Engine + Docker Compose v2.
- **Local backend development:** Python 3.12 (e.g., via `uv`), `pip` / `uv`.
- **Local frontend development:** Node.js 20+ (verified on v24.19.0) and npm.
- **Native Android client build:** JDK 17, Android SDK Platform 35, and Android `adb` (for USB testing).

## 5. Frontend Setup

```powershell
npm --prefix frontend install
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run typecheck
npm --prefix frontend run test -- --run
npm --prefix frontend run build
```

Start the Vite dev server (proxies `/api` and `/health` to `APPCHECK_API_PROXY`, default `http://127.0.0.1:8000`):

```powershell
npm --prefix frontend run dev
```

## 6. Backend Setup

Create a Python 3.12 virtual environment and install dependencies:

```powershell
uv venv .venv --python 3.12
uv pip install --python .venv\Scripts\python.exe -e "backend[dev]"
```

Run quality checks and tests:

```powershell
cd backend
..\.venv\Scripts\ruff.exe check .
..\.venv\Scripts\ruff.exe format --check .
..\.venv\Scripts\mypy.exe app
..\.venv\Scripts\pytest.exe -q
```

## 7. Database Configuration

- **Production / Docker Compose:** PostgreSQL 16 via `DATABASE_URL` (`postgresql+psycopg://...`; plain `postgresql://` URLs are automatically normalised to `postgresql+psycopg://`).
- **Local development & tests:** SQLite (`sqlite:///./data/appcheck.db`) with WAL journal mode, foreign keys enabled, and a configurable `SQLITE_BUSY_TIMEOUT_MS` (default `10000`).

Run Alembic migrations from `backend/`:

```powershell
..\.venv\Scripts\alembic.exe upgrade head
```

## 8. Redis and Background Worker Setup

APK scans are queued to Redis (`REDIS_URL`) on the `appcheck` RQ queue and executed asynchronously by the worker process:

```powershell
cd backend
..\.venv\Scripts\python.exe -m app.workers.start
```

On startup, `app.workers.start` reconciles any stale active scans that lack a live RQ job (marking them `Failed` with a descriptive reason) before consuming new jobs.

When Redis/workers are unavailable in local or free-tier deployments, set `SYNC_FALLBACK=true` to execute queued scans via FastAPI `BackgroundTasks` in-process after returning `202 Accepted`.

## 9. MobSF Configuration

- MobSF (`opensecurity/mobile-security-framework-mobsf:v4.7.1`) runs on the private `appcheck-internal` Docker network with `MOBSF_API_ONLY=1` and `MOBSF_ASYNC_ANALYSIS=0`, with no host ports exposed.
- Only the backend API and worker communicate with MobSF using `MOBSF_BASE_URL` and `MOBSF_API_KEY`. The browser and Android client never receive MobSF credentials.
- For standalone Windows development without Docker, `scripts/start-local.ps1` looks for a native MobSF installation under `.cache/mobsf` on `127.0.0.1:8008`.

## 10. Android Setup

`android-native/` is the canonical Android project (`AppCheckNative`). It invokes `npm run build -- --base /mobile/` inside `frontend/` during Gradle's `preBuild` phase and serves the compiled SPA locally inside a hardened `WebView` (`WebViewAssetLoader`, strict CSP, no file/content URL access).

Configuration properties (Gradle `-P` or environment variables):
- `appcheckOrigin` / `APPCHECK_ORIGIN`: UI/API origin loaded by the WebView (defaults to `http://127.0.0.1:8010` for local development).
- `appcheckApiOrigin` / `APPCHECK_API_ORIGIN`: Optional HTTPS upstream health endpoint for hosted builds (empty by default).

From `android-native/` (with `JAVA_HOME` set to JDK 17 and `ANDROID_HOME` pointing to Android SDK 35):

```powershell
.\gradlew.bat assembleDebug lintDebug
```

For USB testing against a local backend on port `8010`:

```powershell
& "$env:ANDROID_HOME/platform-tools/adb.exe" reverse tcp:8010 tcp:8010
```

Then open **Settings** in the Android app and select **Use USB scanner**.

## 11. Environment Variables

Copy `.env.example` to `.env` and fill in random secrets (never commit `.env`):

| Variable | Description | Default / Example |
|---|---|---|
| `ENVIRONMENT` | Runtime mode (`development`, `test`, `production`) | `development` |
| `DATABASE_URL` | SQLAlchemy database URL | `postgresql+psycopg://appcheck:...@postgres:5432/appcheck` |
| `REDIS_URL` | Redis connection string for RQ | `redis://:...@redis:6379/0` |
| `MOBSF_BASE_URL` | Internal MobSF base URL | `http://mobsf:8000` |
| `MOBSF_API_KEY` | MobSF API key (required in `production`) | *(secret)* |
| `QUARK_RULES_DIR` | Optional Quark Engine rules directory override | `/opt/quark-rules/rules` (Docker) |
| `ENGINE_TIMEOUT_SECONDS` | Per-engine timeout budget in seconds | `300` |
| `OLLAMA_ORIGIN` | Optional local Ollama endpoint for `/api/v1/assistant` | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Ollama model tag for `/api/v1/assistant` | `qwen2.5-coder:3b` |
| `APPCHECK_API_KEY` | Shared API key for `X-API-Key` (`PAYSHIELD_API_KEY` also accepted as fallback alias) | *(secret)* |
| `CORS_ORIGINS` | Comma-separated allowed browser origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `SYNC_FALLBACK` | Run scans in-process via `BackgroundTasks` if Redis is down | `false` |
| `UPLOAD_DIR` | Private APK storage directory | `./uploads` (`/data/uploads` in Docker) |
| `REPORTS_DIR` | Raw MobSF JSON report storage directory | `./reports` (`/data/reports` in Docker) |
| `SQLITE_BUSY_TIMEOUT_MS` | SQLite lock timeout in ms | `10000` |
| `MAX_APK_SIZE_BYTES` | Maximum APK upload size in bytes | `314572800` (300 MiB) |
| `MAX_ZIP_ENTRIES` | Maximum ZIP entries allowed in an APK | `20000` |
| `MAX_ZIP_UNCOMPRESSED_BYTES` | Maximum uncompressed APK size in bytes | `524288000` (500 MiB) |

## 12. How to Run the Project

### Option A: Docker Compose (Recommended Full Stack)

```powershell
Copy-Item .env.example .env
# Edit .env with strong random passwords/keys
docker compose up -d --build
# API docs: http://127.0.0.1:8000/docs
```

To verify MobSF connectivity inside Compose:

```powershell
docker compose --profile probe run --rm mobsf-probe
```

### Option B: Local API + Frontend (Without Docker)

```powershell
# Terminal 1: Backend API
$env:DATABASE_URL="sqlite:///./data/appcheck.db"
$env:SYNC_FALLBACK="true"
cd backend
..\.venv\Scripts\alembic.exe upgrade head
..\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000

# Terminal 2: Frontend dev server
npm --prefix frontend run dev
```

Or use `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-local.ps1` when native MobSF is installed under `.cache/mobsf`.

## 13. API Endpoints

`/health/*` and `/docs` are open. Every `/api/v1/*` route requires `X-API-Key` when `APPCHECK_API_KEY` is configured.

| Endpoint | Method | Purpose |
|---|---|---|
| `/health/live` | `GET` | Liveness probe (`service: "appcheck-api"`) |
| `/health/ready` | `GET` | Readiness checks for database, Redis, and MobSF |
| `/api/v1/config` | `GET` | Public upload limit (`max_apk_size_bytes`) |
| `/api/v1/overview` | `GET` | Dashboard scan, app, and severity totals |
| `/api/v1/scans/engines/availability` | `GET` | Availability status of MobSF, Androguard, and Quark Engine |
| `/api/v1/scans` | `POST` | Upload one `.apk` (`202 Accepted` with `scan_id` and `sha256`) |
| `/api/v1/scans` | `GET` | Paginated scan history with status filter and sort |
| `/api/v1/scans/{scan_id}` | `GET` | Scan status, score/grade/completeness, metadata, and severity counts |
| `/api/v1/scans/{scan_id}/summary` | `GET` | Indicative risk level, deterministic score/grade, engine contributions, triggers |
| `/api/v1/scans/{scan_id}/engines` | `GET` | Independent status, version, duration, finding count & errors per engine |
| `/api/v1/scans/{scan_id}/permissions` | `GET` | Informational permission and privacy declarations (excluded from score) |
| `/api/v1/scans/{scan_id}/graph` | `GET` | High/Medium/Low finding nodes and evidence-backed relationship edges |
| `/api/v1/scans/{scan_id}/assessment` | `GET` | OWASP MASVS security assessment rules and coverage |
| `/api/v1/scans/{scan_id}/findings` | `GET` | Paginated normalised findings with severity and engine filters |
| `/api/v1/scans/{scan_id}/report` | `GET` | Raw MobSF or multi-engine JSON report stored for the scan |
| `/api/v1/scans/{scan_id}` | `DELETE` | Remove scan record, stored APK, report, and MobSF copy |
| `/api/v1/assistant` | `POST` | Bounded Ollama Q&A over completed/partial findings or permissions |

## 14. Current Limitations

- **Static analysis only:** MobSF inspects APK contents statically; runtime behaviour is not executed or observed.
- **Single `.apk` scope:** Split APKs, XAPK bundles, and AAB files are not supported.
- **Shared demo API key:** Authentication uses one shared `APPCHECK_API_KEY` rather than per-user accounts/RBAC. Anyone with the key can view or delete workspace scans.
- **Android installed-app extraction scope:** `InstalledPackages.java` in `android-native/` currently restricts installed-app extraction to three hardcoded test packages (`jakhar.aseem.diva`, `com.android.insecurebankv2`, `oversecured.ovaa`), whereas the APK file picker (`Upload APK`) supports any `.apk`.
- **Deployment & Android origin configuration:** `android-native/app/build.gradle` accepts `-PappcheckOrigin` / `APPCHECK_ORIGIN` (defaulting safely to `http://127.0.0.1:8010` for local development) and `-PappcheckApiOrigin` / `APPCHECK_API_ORIGIN`. For Vercel frontend hosting, `frontend/vercel.json` intentionally omits any hardcoded backend rewrite; configure `VITE_API_BASE` at build time or add a `/api/:path*` rewrite to your deployed backend URL. `download-site/` retains the historical `PayShield-Native-demo.apk` (v0.3.0) archive explicitly marked as non-AppCheck until a fresh Android build is compiled with JDK 17 + Android SDK 35.
- **PostgreSQL & Live MobSF tests:** Require running PostgreSQL and MobSF services respectively.

## 15. Development Roadmap

- **Phase 1 (Completed):** Repository audit, removal of obsolete transaction-evidence & UPI modules, frontend/backend/Android cleanup, `ScannerAdapter` interface preparation, AppCheck branding, and verification.
- **Three-Engine Pipeline (Implemented):**
  - Androguard static APK/DEX/manifest/permission analysis adapter (`androguard==4.1.4`).
  - Quark Engine behavioural & API pattern analysis adapter (`quark-engine==26.12.1`) using the official `quark-rules` dataset.
  - Multi-engine orchestration with independent per-engine status tracking (`COMPLETED`, `FAILED`, `UNAVAILABLE`), partial scan handling, cross-engine deduplication, evidence-backed finding relationship graph (`@xyflow/react`), separated informational privacy permissions, and deterministic 0–100 / A–F risk scoring.
- **Future Work:** Per-user authentication/RBAC, live Docker MobSF end-to-end verification in a Docker-enabled environment, and release-signed Android AppCheck distribution.
