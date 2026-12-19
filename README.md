# PayShield

PayShield is an Android financial-application security analysis platform. It is being built
in verified phases from `../PROJECT_SPEC.md`; this repository currently contains the Phase 1
foundation only.

## Current status

Phase 1 provides:

- A FastAPI backend skeleton with a liveness endpoint.
- A Vite + React + TypeScript frontend foundation with Tailwind CSS and shadcn-style
  configuration.
- Python 3.12 and Node 22 tooling, tests, linting, formatting and type checking.
- No APK upload, scanning, findings, dashboard or report features yet.

## Stack

- Frontend: React, Vite, TypeScript, Tailwind CSS, shadcn/ui configuration, Vitest and
  React Testing Library.
- Backend: Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy and Alembic.
- Future phases: Redis + RQ worker, MobSF, PostgreSQL and Playwright PDF reports.

## Repository layout

```text
backend/            FastAPI application, tests and Python 3.12 Docker image
frontend/           Vite React application and frontend tooling
docs/               Architecture and integration notes
docker-compose.yml  Added in Phase 2
.env.example        Placeholder configuration; copy to .env locally
PROGRESS.md         Completed and pending work
```

## Local setup

### Backend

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
files are not supported. Upload validation and scanning are implemented in later phases.

## Security and scope

- Only scan APKs you are authorised to analyse. Development will use DIVA, InsecureBankv2
  and OVAA once the scan pipeline exists.
- Uploaded APKs must never be executed on the backend host.
- Automated analysis does not prove that an application is secure. Findings will be
  presented as indicators with confidence levels, not as a security guarantee.
- MobSF, Redis and API secrets must never be exposed to the browser or public network.

## Environment notes

- Project files, npm caches, pip caches and temporary files belong on D:.
- Docker's VM disk currently remains on C: while it has enough internal free space.
  Do not purge Docker volumes: other projects use the MongoDB and PostgreSQL volumes.
- The backend development port is `127.0.0.1:8000`; the Vite port is `5173`. Both were free
  at preflight.
