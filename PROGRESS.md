# PayShield Progress

## Phase 1 — Project architecture and environment setup

Status: complete; awaiting approval before Phase 2

- [x] Confirm repository root: `D:\CoE Internship\PhonePe-Report\payshield`
- [x] Create project metadata and placeholder configuration
- [x] Create FastAPI skeleton and liveness test
- [x] Create frontend scaffold and tooling checks
- [x] Run backend checks under Python 3.12
- [x] Run frontend lint, format, typecheck, tests and build
- [x] Initialise local Git repository
- [x] Record final check results

## Phase 1 verification results

Verified on 2026-12-19.

Backend (`payshield-backend:dev`, Python 3.12.16):

- Ruff lint (`ruff check .`): passed — `All checks passed!`
- Ruff format (`ruff format --check .`): passed — 18 files already formatted
- Mypy (`mypy app`): passed — no issues in 8 source files
- Pytest (`pytest`): passed — 4 tests passed, 1 third-party deprecation warning
- Live container smoke test: `GET /health/live` returned HTTP 200 with
  `{"status":"ok","service":"payshield-api"}`

Frontend (Node v22.21.0, npm 10.9.4):

- ESLint: passed
- Prettier format check: passed
- TypeScript typecheck: passed
- Vitest 3.0.5: 1 test file, 1 test passed
- Vite 6.0.5 production build: passed (JS 188.63 kB, CSS 6.98 kB)

Disk and isolation:

- C: 5.20 GB free at the end of Phase 1 (remained above the 1.5 GB stop limit).
- D: 13.76 GB free at the end of Phase 1.
- Project files, npm cache, npm temp files and test temp files stayed on D:.
- Python dependencies were installed inside the Docker image with `--no-cache-dir`.
- All 7 pre-existing containers and all 11 Docker volumes remained intact. The temporary
  health-check container was removed after the smoke test.

## Changes made during verification

- The backend image runs as the non-root `payshield` user. `/app` is now owned by that user
  so Ruff and Pytest can write their small cache folders inside the container.
- Ruff's source root (`src = ["."]`) now points at the backend project root, so `app`
  imports are correctly treated as first-party imports.
- Vitest moved from 2.1.8 to 3.0.5 because Vitest 2 installed a second, older copy of Vite.
  Vitest 3.0.5 uses the single pinned Vite 6.0.5, fixing the type-check conflict.
- Prettier reformatted `src/App.tsx`.
- The only Pytest warning is a deprecation notice inside a third-party package
  (`starlette`/`anyio`); tests pass and no project code needs changing for it.

## Decisions recorded

- Docker data remains on C: for now; it has enough internal free space for PayShield images.
- Do not reset, purge or prune Docker volumes. Other projects use the Docker data.
- All project files, npm/pip caches and test temporary files stay on D:.
- SQLite will use WAL mode and a busy timeout in later phases.
- Duplicate APKs will return HTTP 409 with the existing scan ID while an active/completed
  scan exists.
- The initial APK size limit is 300 MiB.
- Only single `.apk` uploads are supported initially; split APKs, XAPK and AAB are not.
- MobSF v4.7.1 must be checked with `docker manifest inspect` before pinning. If the tag is
  unavailable, use the newest existing tag and re-verify its API.
- Frontend test runner is Vitest 3.0.5 to stay compatible with the pinned Vite 6.0.5.

## Pending after Phase 1

- Phase 2: Docker Compose, private MobSF and Redis, API probe.
- Phase 3: FastAPI APK upload and validation.
- Phase 4: RQ worker and real MobSF scan integration.
