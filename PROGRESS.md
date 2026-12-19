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

Status: complete and accepted

- [x] `POST /api/v1/scans` (202) and `GET /api/v1/scans/{scan_id}`
- [x] `app/services/apk_validation.py`, `storage.py`, `scan_service.py`
- [x] `Scan` model, `ScanStatus` lifecycle values, Alembic migration
- [x] SQLite WAL mode and a 10 s busy timeout
- [x] Uploads in the named volume `payshield-backend-uploads` at `/data/uploads`;
      SQLite in `payshield-backend-data` at `/data/db`
- [x] Retry semantics: a Failed scan allows a retry that creates a new row/new scan_id;
      the failed row is kept for history

## Phase 4 — Background scan worker and MobSF API integration

Status: implemented; awaiting review

- [x] `app/services/mobsf_client.py`: upload, scan and report_json against MobSF
- [x] `app/workers/scan_worker.py`: RQ job, status transitions, raw report storage
- [x] `app/workers/queue.py` and enqueue-on-upload in the API (503 if the queue is down)
- [x] Compose `worker` service sharing the data, uploads and reports volumes
- [x] Mocked MobSF API tests plus worker success/failure tests
- [x] End-to-end: retry after Failed created a new scan, ran in the worker and Completed
      with a stored raw report
- [ ] Real-APK smoke test (needs practice APKs)

## Practice APKs

Target directory: `D:\authorised-apks`

- [x] `InsecureBankv2-v3.apk` (3,632,378 bytes) from the official release
- [x] `OVAA-1.0.0-app-debug.apk` (5,538,628 bytes) from the official release
- [ ] DIVA: the official repo has no prebuilt APK (no releases; README points to
      payatu.com or a source build with Android Studio)

## Pending after Phase 4

- Phase 5: database and scan history.
- Suggested "Phase 4.5": a small truthful upload/status page (no fake data).
