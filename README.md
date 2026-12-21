# PayShield

PayShield is an Android financial-application security analysis platform. It statically
analyses authorised test APKs with MobSF, presents the results as indicators with
confidence levels, and provides a transaction-evidence workspace for reviewing imported
payment statements.

Results are indicative. PayShield never executes an uploaded APK and never claims that an
app is secure.

## What is implemented

- **APK analysis:** upload one `.apk`, queue a scan, and follow its status. MobSF inspects
  the manifest, certificate, code and embedded files without running the app.
- **Findings and assessment:** normalised findings with severity, confidence and
  recommended fixes; an indicative risk level; payment-rule assessment with OWASP MASVS
  coverage; a structured printable report.
- **Transaction evidence:** CSV statement import with SHA-256 hashing and a chain-of-
  custody log, parsed transactions with filters, cross-source correlation, six togglable
  fraud-indicator rules, and a printable forensic report (HTML and JSON).
- **Dashboard:** totals across scans and evidence imports, recent scans, apps and
  evidence counts, all read from stored data.
- **Web UI:** responsive React application (desktop sidebar, mobile drawer) covering
  every endpoint above, with an API-key gate, a persisted light/dark monochrome theme,
  a command palette (Ctrl/Cmd+K) and clear empty/error/loading states.

## Stack

- Frontend: React 19, Vite, TypeScript, Tailwind CSS, Vitest and React Testing Library.
- Backend: Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy, Alembic and RQ.
- Analysis and queue: MobSF v4.7.1 and Redis 7.4.2, both pinned by digest and private.
- Databases: PostgreSQL in the Compose/Render deployments, SQLite for local runs and tests.

## Repository layout

```text
backend/            FastAPI application, tests, Alembic migrations and Docker image
frontend/           Vite React application and frontend tooling
docs/               Architecture, MobSF API notes and phase reports
scripts/            Read-only MobSF probe used by Compose
docker-compose.yml  Backend, worker, MobSF, Redis and PostgreSQL
.env.example        Placeholder configuration; copy to .env locally
PROGRESS.md         Completed and pending work
```

## API

`/health/*` and `/docs` are open. Every `/api/v1/*` route requires the shared API key.

| Endpoint | Method | Result |
|---|---|---|
| `/health/live` | GET | Liveness probe |
| `/health/ready` | GET | Readiness checks for database, Redis and MobSF (`503` with the checks when degraded) |
| `/api/v1/config` | GET | Public upload limit |
| `/api/v1/overview` | GET | Dashboard totals across scans and evidence |
| `/api/v1/scans` | POST | Upload one APK (`multipart/form-data`, field `file`); `202` with the scan record |
| `/api/v1/scans` | GET | Scan history with pagination, status filter and sort |
| `/api/v1/scans/{scan_id}` | GET | Status and timestamps, or `404` |
| `/api/v1/scans/{scan_id}/summary` | GET | Indicative risk level and severity counts |
| `/api/v1/scans/{scan_id}/assessment` | GET | Payment-rule assessment and MASVS coverage |
| `/api/v1/scans/{scan_id}/findings` | GET | Paginated findings with a severity filter |
| `/api/v1/scans/{scan_id}/report` | GET | Raw MobSF JSON report stored for the scan |
| `/api/v1/scans/{scan_id}` | DELETE | Remove the scan and its stored files |
| `/api/v1/evidence` | POST/GET | Import a CSV statement / list imports |
| `/api/v1/evidence/{id}` | GET/DELETE | One import / remove it (custody history is kept) |
| `/api/v1/evidence/{id}/transactions` | GET | Parsed transactions with direction, counterparty and amount filters |
| `/api/v1/evidence/{id}/custody` | GET | Chain-of-custody log |
| `/api/v1/evidence/{id}/flags` | GET | Fraud indicators for review |
| `/api/v1/evidence/{id}/correlate` | POST | Link matching transactions across sources and refresh indicators |
| `/api/v1/evidence/{id}/report` | GET | Print-friendly forensic report (`409` until parsing completes) |
| `/api/v1/evidence/{id}/report.json` | GET | Forensic report data as JSON |
| `/api/v1/transactions/{id}` | GET | Transaction with its evidence file and custody trail |
| `/api/v1/transactions/{id}/matches` | GET | Cross-source matches for a transaction |
| `/api/v1/rules` | GET | Fraud-indicator rules and their enabled state |
| `/api/v1/rules/{rule_id}` | PATCH | Enable or disable a rule (indicators are rebuilt) |

Upload responses:

| Case | Status |
|---|---|
| Valid APK | `202` with `scan_id`, `sha256`, `status: Queued` |
| Not a `.apk` filename | `415` |
| Empty file | `422` |
| Not a ZIP / corrupt ZIP | `422` |
| Missing `AndroidManifest.xml` | `422` |
| Encrypted archive | `422` |
| Too many entries / too large uncompressed | `422` |
| Unsafe path in filename or ZIP entry | `422` |
| Larger than the configured limit (default 300 MiB) | `413` |
| Duplicate APK while an active/completed scan exists | `409` with the existing `scan_id` |
| Scan queue unavailable | `503` |
| Unknown scan ID | `404` |

Retry semantics: when the previous scan for an APK is `Failed`, a new upload creates a
**new scan row with a new `scan_id`**; the failed row is kept for history. A duplicate of
a scan in any other status returns `409` with that scan's `scan_id`.

No client ever needs the MobSF API key. Only the backend talks to MobSF.

## API access key

Every `/api/v1/*` route requires the shared key from `PAYSHIELD_API_KEY`
(header `X-API-Key`); `/health/*` and `/docs` stay open. Paste the key into the
"API access key" card in the UI - it is stored in that browser only.

This is one shared key for the demo, not individual accounts: anyone with it can see
or delete anyone else's test data. Use synthetic statements only.

## Local setup

### Full stack

```powershell
Copy-Item .env.example .env   # then fill in random secrets (never commit .env)
docker compose up -d --build
# API: http://127.0.0.1:8000/docs
```

### Windows host without Docker

When Docker is unavailable but MobSF is installed natively under `.cache/mobsf`
(Python 3.12 + MobSF v4.7.1), this starts MobSF (`:8008`), the API (`:8010`) and the
web UI (`:5173`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-local.ps1
```

Keys are read from `.env`; nothing secret is printed. Without Redis the API runs
scans in-process (`SYNC_FALLBACK=true`) after returning the queued scan record.

### Backend checks

Use Python 3.12 (the Docker image or a matching virtual environment):

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -e "backend[dev]"
cd backend
..\.venv\Scripts\ruff check .; ..\.venv\Scripts\ruff format --check .
..\.venv\Scripts\mypy app; ..\.venv\Scripts\pytest -q
```

Without Docker or MobSF/Redis, `SYNC_FALLBACK=true` still lets statement imports,
reports, rules and the UI work end to end; APK scans need the MobSF scanner and the
Redis queue.

### Frontend

```powershell
npm --prefix frontend install
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run typecheck
npm --prefix frontend run test -- --run
npm --prefix frontend run build
```

The dev server proxies `/api` and `/health` to `PAYSHIELD_API_PROXY` (default
`http://127.0.0.1:8000`).

## Supported uploads

The initial product scope is **single `.apk` files only**. Split APKs, XAPK files and AAB
files are not supported. Statement imports accept a single `.csv` file.

## Security and scope

- Only scan APKs you are authorised to analyse. Development uses DIVA, InsecureBankv2,
  OVAA and similar deliberately vulnerable test builds.
- Uploaded APKs must never be executed on the backend host.
- Automated analysis does not prove that an application is secure. Findings are
  presented as indicators with confidence levels, not as a security guarantee.
- Transaction flags are indicators for review, never confirmed fraud. The forensic
  report is not independently verified as court-admissible evidence.
- MobSF, Redis and API secrets must never be exposed to the browser or public network.
- MobSF and Redis run on an internal Docker network with no host ports and no internet
  access; see `docs/mobsf-api.md` for the resulting limitations.

## Environment notes

- Project files, npm caches, pip caches and temporary files belong on D:.
- Docker's VM disk currently remains on C: while it has enough internal free space.
  Do not purge Docker volumes: other projects use the MongoDB and PostgreSQL volumes.
- The backend development port is `127.0.0.1:8000`; the Vite port is `5173`.
