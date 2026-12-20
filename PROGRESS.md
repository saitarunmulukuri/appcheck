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

## Phase 5 — Database and scan history

Status: complete and committed

- [x] PostgreSQL 16 (internal network, no host port, 512 MiB limit, named volume);
      SQLite stays for unit tests; Alembic works on both (verified on a fresh Postgres DB)
- [x] Migration 0002: application_name, package_name, version_name, version_code
      extracted from real MobSF reports (null when absent)
- [x] GET /api/v1/scans with pagination, status filter and sort
- [x] DELETE /api/v1/scans/{id} removes row, APK, report and MobSF's copy (verified live)

## Phase 6 — Real findings extraction

Status: partly done

- [x] `docs/mobsf-report-structure.md` written from the real InsecureBankv2 and OVAA reports
- [ ] Finding model and migration 0003
- [ ] Normaliser modules in `app/scanners/`
- [ ] Worker "Processing findings" stage (idempotent)
- [ ] GET /api/v1/scans/{id}/findings and /report endpoints
- [ ] Tests with trimmed real-report fixtures

## P1 - Mobile Apps list with "Add from files"

Status: complete; tagged `demo-ready`

- [x] `AppsList` component with grouped apps and an "Add from files" Android-friendly
      file picker
- [x] "apps" tab in the UI
- [x] 4 component tests; frontend lint, format, typecheck, tests and build pass

## Item C - remove APKs, clean home, diff column, transaction import

Status: complete

- [x] Remove/Delete buttons for scans (Apps and Scans views)
- [x] Dashboard no longer auto-selects scans; stat cards removed from home
- [x] Diff column (New / Changed / Unchanged vs the previous scan of the same app)
- [x] Evidence tab: CSV import, custody log, transactions with filters
- [x] Backend models + migration 0004 for evidence, custody and transactions
- [x] 90 backend tests, 23 frontend tests, all checks green

NEXT: P3

## P2 - Payment rules and MASVS mapping

Status: complete

- [x] 12 payment rules with MASVS-v2 categories and support levels
- [x] `GET /api/v1/scans/{id}/assessment` (indicative), MASVS coverage
- [x] MASVS shown in the findings table and cards
- [x] Evidence delete endpoint (custody kept) + UI Remove; demo import removed
- [x] APK download link (`public/PayShield-debug.apk`)
- [x] Frontend deployed to Vercel (deployment protection disabled)
- [x] 96 backend tests, 23 frontend tests, all checks green

## B1 - Evidence log and transaction detail

Status: complete; awaiting review

- [x] Migration 0005 (transaction_id, verification_status, evidence_source)
- [x] `GET /api/v1/transactions/{id}` with evidence file and custody trail
- [x] Transaction detail page with Details navigation
- [x] 98 backend tests, 25 frontend tests (single-fork run)

NEXT: B2

## B2 - Correlation engine

Status: complete; live proof confirmed

- [x] Migration 0006 (`transaction_links`), exact-reference High and
      amount-window possible Medium matches, cross-source only, idempotent
- [x] `POST /evidence/{id}/correlate`, `GET /transactions/{id}/matches`
- [x] 104 backend tests; live proof appended to `docs/phase-reports/B2.md`

## B3 - Fraud indicator rules

Status: complete (backend verified); frontend test/build blocked by host memory

- [x] Migration 0007: `rule_settings` (with stored recommendation per rule),
      `fraud_flags`
- [x] Six documented, togglable rules; flags rebuilt idempotently per import
- [x] `GET /evidence/{id}/flags`, `GET /rules`, `PATCH /rules/{id}`
- [x] UI shows flags with confidence, evidence and recommendation
- [x] Wording grep: no "confirmed fraud" claims in code or UI
- [x] 113 backend tests
- [ ] Frontend Vitest/build re-run once host memory frees (see BLOCKERS.md)

NEXT: B5

## B4 - Forensic evidence report

Status: complete; awaiting review

- [x] Report data from real stored data (hash, custody, totals, indicators, flags)
- [x] `GET /evidence/{id}/report.json` and print-friendly `/report` (409 unless Completed)
- [x] No Playwright/Chromium - browser Print to PDF
- [x] 131 backend tests; verified live (HTTP 200, 4271-byte HTML)

## Render audit (2026-12-20, unattended)

Status: complete, read-only

- [x] MobSF cannot run on Render free (512 MB RAM): not deployed
- [x] Paid-tier feasibility and cost written up in `docs/render-mobsf-findings.md`
- [x] SYNC_FALLBACK confirmed working (inline Completed import on the public URL)
- [x] Auth re-verified publicly: 401 without key, 200 with key
- [x] Evidence import end-to-end on the public URL: PASS (import, transactions,
      flags, delete 204)

## Render deployment prep (2026-12-20)

Status: config ready; not deployed (user deploys)

- [x] `render.yaml` blueprint (API, worker, free Postgres and Key Value; MobSF not deployed)
- [x] `CORS_ORIGINS` setting (backend reads it instead of a hardcoded origin)
- [x] Plain `postgresql://` URLs automatically use the psycopg driver
- [x] `docs/render-deploy.md` with the exact env vars and free-tier limitations

## Practice APKs

Target directory: `D:\authorised-apks`

- [x] `InsecureBankv2-v3.apk`, `OVAA-1.0.0-app-debug.apk`
- [x] DIVA alternatives from official releases: `Damn-Vulnerable-Bank-v1.1.0.apk`,
      `InsecureShop-v1.0.apk` (both scanned, never executed)
- [ ] DIVA itself: no prebuilt APK in the official repo (README points to payatu.com
      or a source build)

## Pending after Phase 6

- Phase 7 payment rules (design doc not started), the "Phase 4.5" upload/status page,
  and the remaining normaliser work above.

