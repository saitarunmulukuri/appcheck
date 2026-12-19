# PayShield

PayShield is an Android financial-application security analysis platform. It is being built
in verified phases from `../PROJECT_SPEC.md`; this repository currently contains the
Phase 1 foundation, the Phase 2 Docker/MobSF stack and the Phase 3 APK upload API.

## Current status

Implemented so far:

- A FastAPI backend with `GET /health/live`, `POST /api/v1/scans` and
  `GET /api/v1/scans/{scan_id}`.
- Safe APK validation (single `.apk`, size limit, ZIP structure, manifest, entry and
  uncompressed-size limits, path-traversal rejection, encrypted-archive rejection).
- Content-addressed APK storage and SHA-256 hashing.
- A `scans` table managed by Alembic, with SQLite WAL mode and a busy timeout.
- An RQ worker that uploads the stored APK to MobSF, runs the scan and stores the raw
  JSON report (findings normalisation comes later).
- A Vite + React + TypeScript frontend foundation with Tailwind CSS and shadcn-style
  configuration (placeholder page only; the dashboard is a later phase).
- Docker Compose with a private MobSF and Redis, and a single-file backend image that
  runs migrations on start.
- Python 3.12 and Node 22 tooling, tests, linting, formatting and type checking.

Not implemented yet: findings extraction/normalisation, dashboard, comparison,
reports and authentication.

## Stack

- Frontend: React, Vite, TypeScript, Tailwind CSS, shadcn/ui configuration, Vitest and
  React Testing Library.
- Backend: Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy and Alembic.
- Infra: Docker Compose, MobSF v4.7.1 (pinned by digest), Redis 7.4.2 (pinned by digest),
  an RQ worker, and named volumes for the SQLite database, uploads and raw reports.
- Future phases: PostgreSQL and Playwright PDF reports.

## Repository layout

```text
backend/            FastAPI application, tests, Alembic migrations and Docker image
frontend/           Vite React application and frontend tooling
docs/               Architecture and MobSF API notes
scripts/            Read-only MobSF probe used by Compose
docker-compose.yml  Backend, MobSF and Redis with private networks
.env.example        Placeholder configuration; copy to .env locally
PROGRESS.md         Completed and pending work
```

## API (Phase 3)

| Endpoint | Method | Result |
|---|---|---|
| `/health/live` | GET | Liveness probe |
| `/api/v1/scans` | POST | Upload one APK (`multipart/form-data`, field `file`); returns `202` with the scan record |
| `/api/v1/scans/{scan_id}` | GET | Returns the scan's status and timestamps, or `404` |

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

### Backend checks

The host Python is 3.14, while the project targets Python 3.12. Run backend checks inside
the Docker image so the runtime matches the specification.

```powershell
docker build -t payshield-backend:dev -f backend/Dockerfile backend
docker run --rm payshield-backend:dev sh -lc "ruff check . && ruff format --check . && mypy app && pytest -q"
```

### Frontend

All npm caches, temporary files and dependencies must stay on D:.

```powershell
$env:npm_config_cache = "D:\CoE Internship\PhonePe-Report\payshield\.cache\npm"
$env:TEMP = "D:\CoE Internship\PhonePe-Report\payshield\.cache\tmp"
$env:TMP = $env:TEMP
npm --prefix frontend install
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run typecheck
npm --prefix frontend run test -- --run
npm --prefix frontend run build
```

## Supported uploads

The initial product scope is **single `.apk` files only**. Split APKs, XAPK files and AAB
files are not supported.

## Security and scope

- Only scan APKs you are authorised to analyse. Development will use DIVA, InsecureBankv2
  and OVAA once the scan pipeline exists.
- Uploaded APKs must never be executed on the backend host.
- Automated analysis does not prove that an application is secure. Findings will be
  presented as indicators with confidence levels, not as a security guarantee.
- MobSF, Redis and API secrets must never be exposed to the browser or public network.
- MobSF and Redis run on an internal Docker network with no host ports and no internet
  access; see `docs/mobsf-api.md` for the resulting limitations.

## Environment notes

- Project files, npm caches, pip caches and temporary files belong on D:.
- Docker's VM disk currently remains on C: while it has enough internal free space.
  Do not purge Docker volumes: other projects use the MongoDB and PostgreSQL volumes.
- The backend development port is `127.0.0.1:8000`; the Vite port is `5173`.
