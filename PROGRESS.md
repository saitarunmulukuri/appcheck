# PayShield Progress

## Phase 1 — Project architecture and environment setup

Status: complete and approved

- [x] Repository skeleton, FastAPI liveness endpoint, frontend scaffold
- [x] Ruff, format, Mypy, Pytest; ESLint, Prettier, TypeScript, Vitest, Vite build

## Phase 2 — Docker Compose and MobSF integration

Status: complete and approved

- [x] `docker-compose.yml` with backend, MobSF v4.7.1 and Redis 7.4.2 (both pinned by digest)
- [x] Private networks: `payshield-internal` (`Internal: true`), `payshield-edge`
- [x] Only `127.0.0.1:8000` published; MobSF and Redis have no host ports
- [x] Memory limits: backend 512 MiB, Redis 256 MiB, MobSF 3 GiB (verified live)
- [x] MobSF API key via `MOBSF_API_KEY`; unauthenticated API calls return 401
- [x] `.env` holds generated secrets and is Git-ignored; `.env.example` has placeholders
- [x] `docs/mobsf-api.md` records the verified API and the no-internet limitation

## Phase 3 — FastAPI backend and APK upload

Status: implemented; awaiting review

- [x] `POST /api/v1/scans` (202) and `GET /api/v1/scans/{scan_id}`
- [x] `app/services/apk_validation.py`, `storage.py`, `scan_service.py`
- [x] `Scan` model, `ScanStatus` lifecycle values, Alembic migration
- [x] SQLite WAL mode and configurable busy timeout
- [x] Tests with in-suite fixtures for every rejected and accepted case
- [ ] Review approval

## Pending after Phase 3

- Phase 4: RQ worker and real MobSF scan integration.
- Suggested "Phase 4.5": a small truthful upload/status page (no fake data).
- Practice APKs (DIVA, InsecureBankv2, OVAA) are needed from Phase 4 for real scans.
