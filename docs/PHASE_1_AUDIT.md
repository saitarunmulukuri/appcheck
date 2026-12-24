# AppCheck — Phase 1 Audit & Final Verification Report

**Date:** 2026-12-22  
**Scope:** Phase 1 only — repository audit, removal of obsolete PayShield transaction-evidence and UPI/payment-specific modules, AppCheck rebranding, `.env` configuration, environment audit, regression verification, and blocker documentation.

---

## 1. Original Project Architecture (PayShield)

PayShield was originally built as two coupled domains sharing one repository:

1. **Android APK Static Analysis (Core Security Pipeline):**
   - React 19 + Vite + TypeScript + Tailwind SPA (`frontend/`).
   - FastAPI API (`backend/`) validating single `.apk` uploads, computing SHA-256 digests, queuing jobs via Redis + RQ to a background worker (`scan_worker.py`), invoking MobSF v4.7.1 (`MobsfClient`), normalising findings (`app/scanners/`), computing indicative risk levels (`risk_service.py`), evaluating 12 MASVS-mapped security rules (`app/rules/`), and displaying scan history, findings, diffs, and printable reports.
   - Two Android wrappers existed side-by-side:
     - `frontend/android/` + `frontend/capacitor.config.ts` (older Capacitor 6 remote WebView shell `com.payshield.app` v1.0, plus a 7.2 MB legacy binary).
     - `android-native/` (newer native Java WebView shell `com.payshield.nativeapp` v0.4.0 that builds and embeds `frontend/dist` at `/mobile/` via `WebViewAssetLoader` and provides native file/installed-app pickers).
2. **Transaction Evidence & Fraud-Indicator Module (Obsolete):**
   - CSV payment statement import (`evidence.py`), SHA-256 statement hashing, append-only `custody_events`, UPI/bank CSV parser (`statement_parsers/csv_parser.py`), cross-source `transaction_links` correlation (`correlation_service.py`), 6 togglable fraud indicator rules (`fraud_rules.py`, `rules.py`, `RuleSetting`, `FraudFlag`), printable HTML/JSON forensic reports (`forensic_report.py`, `evidence_analysis.py`), and 4 dedicated React pages (`EvidencePage`, `EvidenceReportPage`, `TransactionDetailPage`, `RulesPage`).

---

## 2. Files and Modules Inspected

- **Root & Deployment:** `README.md`, `PROGRESS.md`, `docker-compose.yml`, `render.yaml`, `.env.example`, `.env` (git-ignored, created locally), `.gitignore`.
- **Backend:** `pyproject.toml`, `Dockerfile`, `alembic.ini`, `app/main.py`, `app/core/*`, `app/database/*`, `app/api/router.py`, all route modules under `app/api/routes/`, all model modules under `app/models/`, all schema modules under `app/schemas/`, `app/rules/*`, all scanner modules under `app/scanners/`, `app/services/*`, `app/workers/*`, `app/reports/*`, all migrations under `migrations/versions/`, and all test modules under `tests/`.
- **Frontend:** `package.json`, `index.html`, `vite.config.ts`, `vercel.json`, `src/App.tsx`, `src/lib/*`, `src/components/*`, `src/pages/*`, and all Vitest test files.
- **Android & Scripts:** `android-native/**`, `download-site/**`, `scripts/*` (plus `frontend/android/**` and `frontend/capacitor.config.ts` prior to removal).

---

## 3. Obsolete Functionality Removed

### Backend Files Removed (21 items)
- **Routes:** `backend/app/api/routes/evidence.py`, `backend/app/api/routes/rules.py`, `backend/app/api/routes/transactions.py`
- **Models:** `backend/app/models/evidence.py`, `backend/app/models/correlation.py`, `backend/app/models/fraud.py`
- **Schemas:** `backend/app/schemas/evidence.py`, `backend/app/schemas/fraud.py`
- **Services:** `backend/app/services/correlation_service.py`, `backend/app/services/evidence_analysis.py`, `backend/app/services/evidence_service.py`, `backend/app/services/fraud_rules.py`, `backend/app/services/statement_parsers/` (`__init__.py`, `csv_parser.py`)
- **Workers & Reports:** `backend/app/workers/evidence_worker.py`, `backend/app/reports/forensic_report.py`
- **Obsolete Tests:** `backend/tests/test_correlation.py`, `backend/tests/test_csv_parser.py`, `backend/tests/test_evidence_api.py`, `backend/tests/test_evidence_report.py`, `backend/tests/test_fraud_rules.py`, `backend/tests/test_transactions_api.py`
- **Renamed/Replaced:** `backend/app/rules/payment_rules.py` → `backend/app/rules/security_rules.py`; `backend/tests/test_payment_rules.py` → `backend/tests/test_security_rules.py`

### Frontend Files & Dependencies Removed
- **Pages & Tests:** `EvidencePage.tsx`, `EvidencePage.test.tsx`, `EvidenceReportPage.tsx`, `TransactionDetailPage.tsx`, `TransactionDetailPage.test.tsx`, `RulesPage.tsx`, `RulesPage.test.tsx`
- **Duplicate Android Wrapper & Legacy Binary:** `frontend/android/`, `frontend/capacitor.config.ts`, `frontend/public/PayShield-debug.apk`
- **Unused npm dependencies:** `@capacitor/android`, `@capacitor/cli`, `@capacitor/core` removed from `frontend/package.json` and `frontend/package-lock.json`.

### Database Schema Changes
- Preserved migrations `20261219_0001` through `20261219_0007` intact (no destructive history rewriting).
- Added migration `backend/migrations/versions/20261222_0008_remove_transaction_evidence_tables.py` (`down_revision = "20261219_0007"`), which checks `inspector.has_table(...)` and drops `fraud_flags`, `rule_settings`, `transaction_links`, `transactions`, `custody_events`, and `evidence_imports`, leaving `scans` and `findings` data intact.

---

## 4. Files and Modules Preserved

- **APK Validation & Storage:** `backend/app/services/apk_validation.py`, `backend/app/services/storage.py`, `backend/app/services/scan_service.py`.
- **MobSF Integration & Worker:** `backend/app/services/mobsf_client.py`, `backend/app/services/readiness.py`, `backend/app/workers/scan_worker.py`, `backend/app/workers/reconcile.py`, `backend/app/workers/start.py`, `backend/app/workers/queue.py`.
- **Findings, Risk & MASVS Rules:** `backend/app/models/scan.py`, `backend/app/models/scan_status.py`, `backend/app/models/finding.py`, `backend/app/services/findings_service.py`, `backend/app/services/risk_service.py`, `backend/app/rules/assessment.py`, `backend/app/rules/security_rules.py`, and all 6 MobSF section normalisers (relocated under `backend/app/scanners/mobsf/`).
- **Frontend APK Analysis UI:** `OverviewPage.tsx`, `UploadPage.tsx`, `ScansPage.tsx`, `ScanDetailPage.tsx`, `ReportPage.tsx`, `AppsPage.tsx`, `InstalledAppsPage.tsx`, `SettingsPage.tsx`, `AppShell.tsx`, `CommandPalette.tsx`, `ApiKeyCard.tsx`, `FindingsTable.tsx`, `ResultsPanel.tsx`, `ProgressCard.tsx`, `UploadCard.tsx`, `InstalledAppsCard.tsx`, `AppsList.tsx`, and supporting utilities.
- **Canonical Android App:** `android-native/` (`MainActivity.java`, `InstalledPackages.java`, `AndroidManifest.xml`, `app/build.gradle`, `network_security.xml`, `settings.gradle`).

---

## 5. Architecture & Configuration Changes

1. **Scanner Abstraction Preparation:**
   - Added `ScannerResult` and `ScannerAdapter` (`Protocol`) in `backend/app/scanners/base.py`.
   - Grouped MobSF normalisers and `MobsfScannerAdapter` under `backend/app/scanners/mobsf/`.
   - Kept `backend/app/scanners/normaliser.py` (`normalise_report(report_text, *, engine="mobsf")`) as the unified dispatcher without empty placeholder directories.
2. **Backend Sort & Compose Fixes:**
   - Fixed a non-deterministic sort tiebreaker in `backend/app/api/routes/scans.py` (`list_scans`): changed `(order, Scan.id)` to `(Scan.created_at.desc(), Scan.id.desc())` for descending sort.
   - Added `backend: condition: service_healthy` to `worker.depends_on` in `docker-compose.yml` so `worker` cannot race `backend`'s `alembic upgrade head` startup command.
3. **Stale Deployment URL & Vercel Rewrite Cleanup:**
   - Replaced legacy PayShield URLs in `android-native/app/build.gradle` and `MainActivity.java` with `appcheckOrigin` / `APPCHECK_ORIGIN` (defaulting safely to `http://127.0.0.1:8010`) and optional `appcheckApiOrigin` / `APPCHECK_API_ORIGIN` (empty by default).
   - Removed the stale rewrite from `frontend/vercel.json` (no invalid or PayShield rewrite destination remains in active config; Vercel deployments configure `VITE_API_BASE` or add their deployed backend rewrite explicitly).
   - Updated `download-site/index.html` to remove the download CTA and state explicitly that no current AppCheck Android APK has been built yet and that the archived `PayShield-Native-demo.apk` (v0.3.0) is a legacy PayShield artifact, not an AppCheck release.
4. **Configuration & Local `.env` Creation:**
   - Updated `Settings` (`backend/app/core/config.py`) to `app_name = "AppCheck"`, default SQLite path `sqlite:///./data/appcheck.db`, and `appcheck_api_key` using `AliasChoices("APPCHECK_API_KEY", "PAYSHIELD_API_KEY")`.
   - Updated `frontend/src/lib/env.ts` and `frontend/src/lib/api.ts` to prefer `APPCHECK_API_KEY` / `appcheck-api-key` while reading legacy `PAYSHIELD_*` values as fallback.
   - Created git-ignored root `.env` from `.env.example` with randomly generated credentials for PostgreSQL, Redis, MobSF, and AppCheck (verified via `git check-ignore -v .env` and `Settings(_env_file='.env')`; zero placeholder secrets remain and zero secret values are logged).
   - Updated `backend/tests/fixtures/README.md` (`appcheck-backend-reports`).

---

## 6. Environment Installation Status (Latest Re-Audit)

| Prerequisite | Status | Observed Details |
|---|---|---|
| **Python 3.12 (project venv)** | **INSTALLED** | `.venv\Scripts\python.exe` → `Python 3.12.13` (`uv 0.11.28`; system `python` is `3.15.2`, `py` also sees `3.14.6`) |
| **Node.js & npm** | **INSTALLED** | `node v24.19.0`, `npm 11.17.0` |
| **`.env` local configuration** | **CONFIGURED** | Created locally and git-ignored; PostgreSQL, Redis, MobSF, and AppCheck keys populated with random values |
| **WSL 2** | **NOT INSTALLED** | `C:\WINDOWS\system32\wsl.exe` present, `wsl --status` reports WSL is not installed (`wsl.exe --install` required) |
| **Docker Desktop / Engine / Compose** | **NOT INSTALLED** | `docker` / `docker-compose` missing; `C:\Program Files\Docker` absent |
| **Java JDK 17** | **NOT INSTALLED** | `java` / `javac` missing; `JAVA_HOME` unset |
| **Android Studio / SDK 35 / Build Tools / ADB** | **NOT INSTALLED** | `ANDROID_HOME` and `ANDROID_SDK_ROOT` unset; `adb` / `gradle` missing; SDK directories absent |
| **Authorised test `.apk`** | **MISSING** | `D:\authorised-apks` missing; no authorised test `.apk` found on `C:\` or `D:\` |

*(Unresolved observation: `android-native/gradle/wrapper/gradle-wrapper.properties` currently specifies `gradle-9.7.1-bin.zip` alongside AGP `8.13.0` in `app/build.gradle`; left unchanged pending an actual build once JDK 17 & Android SDK 35 are installed.)*

---

## 7. Security Issues & Configuration Findings Identified

| Finding | Status / Assessment |
|---|---|
| **Shared Demo API Key** | All `/api/v1/*` routes share one static key (`APPCHECK_API_KEY`) compared with `hmac.compare_digest`. Auth is disabled if unset in `development`/`test`, while `production` fails closed via Pydantic validator. Not multi-tenant. |
| **Stale PayShield Deployment URLs** | Removed from `android-native/app/build.gradle`, `MainActivity.java`, and `frontend/vercel.json`. |
| **Legacy Download Artifact** | `download-site/index.html` marks `PayShield-Native-demo.apk` as an archived legacy PayShield v0.3.0 artifact and states no AppCheck APK has been built yet. |
| **Android Installed-App Allowlist** | `android-native/.../InstalledPackages.java` restricts installed-app extraction to `jakhar.aseem.diva`, `com.android.insecurebankv2`, and `oversecured.ovaa`. File-picker uploads (`Upload APK`) work for any `.apk`. |
| **Android Package ID** | `android-native/app/build.gradle` retains `applicationId 'com.payshield.nativeapp'` and package `com.payshield.nativeapp` until JDK 17 + Android SDK verification and release signing. |
| **File Upload, Temp & Secret Hygiene** | Verified safe: streaming size cap, ZIP bomb/traversal/encryption checks, `AndroidManifest.xml` check, `tempfile.mkstemp` cleanup, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`. `.env` is ignored by `.gitignore`; zero secrets committed in `git ls-files`. |
| **Dependency Vulnerabilities** | `npm --prefix frontend audit --omit=dev` reported `0` vulnerabilities across production frontend dependencies. |

---

## 8. Commands Executed & Verification Results

### Environment & Configuration Commands Executed
- Environment audit script checking `wsl`, `docker`, `java`, `javac`, `gradle`, `adb`, `node`, `npm`, `.venv\Scripts\python.exe`, `JAVA_HOME`, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, standard directories, `.env`, and `.apk` files → confirmed Python 3.12.13 venv and Node/npm present; Docker/WSL2/JDK17/Android SDK/test APK missing.
- Local `.env` generation + `git check-ignore -v .env` → `.gitignore:2:.env .env`, all 8 credential fields configured without placeholder strings.
- `Settings(_env_file='.env')` validation → `app_name= AppCheck env= development pg_set= True redis_set= True mobsf_key_set= True api_key_set= True`.

### Infrastructure, Android & Live Scan Status
- **Docker Compose (`docker compose config`, `docker compose up -d --build`):** **BLOCKED** — Docker Desktop and WSL 2 are not installed (approval required before system installation).
- **PostgreSQL & Redis connectivity:** **BLOCKED** — Containers/services unavailable (`test_alembic_upgrade_head_on_fresh_postgres` skipped).
- **MobSF (`mobsf-probe`):** **BLOCKED** — Container/service unavailable (client & worker tested via mocks in `test_mobsf_client.py` and `test_scan_worker.py`).
- **Android Build (`.\gradlew.bat assembleDebug lintDebug`):** **BLOCKED** — JDK 17 (`JAVA_HOME`) and Android SDK Platform 35 (`ANDROID_HOME`) are not installed.
- **Actual End-to-End APK Scan:** **BLOCKED** — Docker stack unavailable and no authorised test `.apk` file is present.

### Backend Regression Results (`backend/`, Python 3.12.13)
- `..\.venv\Scripts\ruff.exe check .`: **PASSED** (`All checks passed!`)
- `..\.venv\Scripts\ruff.exe format --check .`: **PASSED** (`80 files already formatted`)
- `..\.venv\Scripts\mypy.exe app`: **PASSED** (`Success: no issues found in 53 source files`)
- `..\.venv\Scripts\pytest.exe -rA`: **104 passed, 1 skipped** in 3.72s (includes SQLite fresh & `0007 -> 0008` upgrade migration tests, APK validation, SHA-256, mocked MobSF client/worker, security rules, MASVS coverage, and API hardening)

### Frontend Regression Results (`frontend/`, Node `v24.19.0`)
- `npm --prefix frontend run format:check`: **PASSED**
- `npm --prefix frontend run lint`: **PASSED** (0 errors, 1 pre-existing `react-refresh/only-export-components` warning in `SeverityChip.tsx`)
- `npm --prefix frontend run typecheck`: **PASSED** (`tsc --noEmit`)
- `npm --prefix frontend run test -- --run`: **PASSED** (18 test files, 67 tests passed in 6.62s)
- `npm --prefix frontend run build`: **PASSED** (`vite build` succeeded in 2.66s; output in `frontend/dist/`)

---

## 9. Remaining Blockers & Next Actions

1. **System Prerequisite Installation (Requires User Approval):**
   - WSL 2 + Docker Desktop (`wsl --install`, `winget install --id Docker.DockerDesktop -e`)
   - JDK 17 + Android Studio / SDK Platform 35 + Platform-Tools (`winget install --id EclipseAdoptium.Temurin.17.JDK -e`, `winget install --id Google.AndroidStudio -e`, `winget install --id Google.PlatformTools -e`)
2. **Authorised Test APK (Requires User Input):** Provide or confirm path to an authorised test `.apk` (e.g., OVAA, DIVA, or InsecureBankv2) for the real end-to-end MobSF scan.

---

## 10. Final Phase 1 Status

**PARTIALLY COMPLETED** — Code cleanup, local `.env` creation, configuration verification, migration safety tests, and full backend/frontend regression suites are complete and passing. Live Docker/PostgreSQL/Redis/MobSF verification, real end-to-end APK scanning, and the Android Gradle build remain **BLOCKED** pending prerequisite software installation (with user approval) and an authorised test APK.
