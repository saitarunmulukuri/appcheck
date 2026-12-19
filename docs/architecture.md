# PayShield Architecture

## Purpose

PayShield will accept a single Android APK, validate it safely, scan it with MobSF and
present evidence-based findings. Automated results are indicators, not proof that an
application is secure.

## Phase 1 boundary

Phase 1 contains only the repository skeleton, a FastAPI liveness endpoint and frontend
tooling. Upload, database models, background jobs and MobSF integration are implemented in
later phases.

## Planned components

1. React frontend for upload, scan progress, findings, comparison and reports.
2. FastAPI backend for validation, scan records, findings and report access.
3. Redis + RQ worker for background scans.
4. MobSF running privately in Docker for static APK analysis.
5. SQLite for local development and PostgreSQL for production.

## Planned scan flow

1. The API validates the upload and stores it privately with a SHA-256 hash.
2. The API creates a queued scan and enqueues an RQ job.
3. The worker verifies the file, uploads it to MobSF and starts a synchronous scan.
4. The raw MobSF report is saved outside the database.
5. A later phase normalises findings, maps them to MASVS and displays them.
6. A scan is complete only when its real report has been stored.

## Network boundaries

- MobSF and Redis must have no public host ports.
- Only the backend and worker join the private MobSF network.
- The backend development port binds to `127.0.0.1:8000` only.
- PostgreSQL, when added, is internal-only and never publishes a host port.

## Phase order

- Phase 1: architecture and environment.
- Phase 2: Docker Compose and MobSF.
- Phase 3: FastAPI APK upload and validation.
- Phase 4: RQ worker and MobSF integration.
- Phase 5 onward: database history, findings, rules, MASVS, UI, reports, hardening and
  deployment.

## Key constraints

- Never execute uploaded APKs on the backend host.
- Never invent MobSF responses, CVEs or findings.
- Store SHA-256 separately from MobSF's MD5 scan hash.
- Only use authorised test APKs during development.
- Initial upload scope is a single `.apk`; split APKs, XAPK and AAB are unsupported.
