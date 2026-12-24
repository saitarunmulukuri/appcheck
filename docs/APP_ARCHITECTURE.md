# AppCheck — Application Architecture

AppCheck is a general-purpose Android APK security analysis platform designed to validate uploaded `.apk` packages, execute independent static analysis across **MobSF**, **Androguard**, and **Quark Engine**, normalise and deduplicate findings into a unified schema, evaluate OWASP MASVS security rules, calculate deterministic risk scores, and present findings, privacy permissions, and finding relationships.

---

## 1. Frontend Architecture (`frontend/`)

- **Framework:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, `@xyflow/react` 13.
- **Routing:** Client-side hash router (`src/lib/router.ts`) supporting static hosting and bundled Android WebView loading without server-side URL rewrites.
  - `/` — `OverviewPage`: Workspace KPIs (`Scans`, `Completed`, `Apps`, `Findings`), severity bar, recent scans, tracked apps.
  - `/upload` — `UploadPage`: Drag-and-drop / file-picker upload (`UploadCard`), native Android picker entry points, pre-upload checklist.
  - `/scans` — `ScansPage`: Paginated, filterable, sortable scan history (including `Completed` and `Partial` states) with delete actions and URL-persisted query state.
  - `/scans/:id` — `ScanDetailPage`: Live polling (`ProgressCard`), indicative risk level + deterministic numeric score (`0-100`) & grade (`A-F`), scan completeness indicator, independent **Analysis Engines** cards (`EngineStatusGrid`), **Findings** filterable by severity & engine (`FindingsTable` / `ResultsPanel`), interactive **High/Medium/Low Relationship Graph** (`FindingRelationshipGraph`), separated informational **Privacy & Permissions** (`PermissionsPanel`), `Assessment` (OWASP MASVS rules & coverage), and `Scan details` (ID, SHA-256, metadata), plus `<Plan />` and `<Assistant />`.
  - `/scans/:id/report` — `ReportPage`: Print-friendly multi-engine assessment report including engine status grid, completeness indicators, findings, MASVS coverage, and separated permissions inventory.
  - `/apps` — `AppsPage`: Applications grouped by `package_name` (or fallback name).
  - `/installed-apps` — `InstalledAppsPage`: Android-native inventory of installed packages (`InstalledAppsCard`).
  - `/settings` — `SettingsPage`: `ApiKeyCard`, Android hosted/USB connection switcher, readiness checks (`database`, `redis`, `mobsf`), engine availability (`mobsf`, `androguard`, `quark`), upload limits, and limitations.

---

## 2. Backend Architecture (`backend/app/`)

```text
backend/app/
  main.py                  FastAPI app factory, CORS, security headers, 500 handler
  core/
    config.py              Pydantic Settings (including QUARK_RULES_DIR, ENGINE_TIMEOUT_SECONDS, OLLAMA_*)
    security.py            Constant-time X-API-Key dependency
  database/
    base.py                SQLAlchemy DeclarativeBase
    session.py             Engine/sessionmaker (PostgreSQL psycopg3 or SQLite WAL)
  models/
    scan.py                Scan ORM model (identity, status, risk_score, risk_grade, risk_level, scan_completeness)
    scan_status.py         Queued, Validating, Scanning, Processing findings, Completed, Partial, Failed
    scan_engine.py         ScanEngineExecution ORM model (per-engine status, version, duration, errors)
    scan_permission.py     ScanPermission ORM model (informational permission observations)
    finding.py             Unified Finding ORM model (contributing_engines, fingerprint, component/class/method)
    finding_relationship.py Evidence-backed graph relationship edges
  schemas/
    scan.py                ScanResponse, ScanListResponse, ScanSummaryResponse
    finding.py             FindingResponse, FindingListResponse
    analysis.py            ScanEngineListResponse, ScanPermissionsResponse, FindingGraphResponse
    assessment.py          SecurityAssessmentResponse, SecurityRuleResultResponse
    overview.py            OverviewResponse, AppOverviewResponse
  api/
    router.py              Authenticated /api/v1 router (config, overview, scans, assistant)
  scanners/
    base.py                EngineStatus, Severity, Confidence, PermissionObservation, NormalisedFinding, ScannerResult, ScannerAdapter
    registry.py            Canonical registration of MobSF, Androguard, and Quark Engine adapters
    permissions_catalog.py Android permission guidance & API marker mapping
    correlation.py         Cross-engine deduplication, permission merging & finding relationship correlation
    normaliser.py          Engine-routed report normaliser
    mobsf/                 MobSF REST adapter + manifest/code/permissions/certificate/secrets/trackers normalisers
    androguard/            Androguard adapter + manifest, DEX/API, permission analysers
    quark/                 Quark Engine adapter + bounded subprocess runner, rule analyser, normaliser
  rules/
    security_rules.py      OWASP MASVS security rules
    assessment.py          Rule evaluation & MASVS coverage aggregation
  services/
    apk_validation.py      Extension, ZIP integrity, traversal, encryption, size & manifest checks
    storage.py             Streaming temp file write + SHA-256 + content-addressed APK storage
    orchestrator.py        Concurrent multi-engine execution, partial status & report coordination
    findings_service.py    Deduplication, permission, relationship & risk persistence
    risk_service.py        Deterministic 0-100 scoring, A-F grading, completeness & indicative risk level
    readiness.py           Database, Redis, MobSF, Androguard, and Quark Engine availability checks
  workers/
    queue.py               RQ queue ("appcheck")
    scan_worker.py         RQ job orchestrating MobSF, Androguard, and Quark Engine
    reconcile.py           Marks abandoned active scans Failed on worker startup
    start.py               Worker entrypoint
```

---

## 3. Android Architecture (`android-native/`)

- **Canonical Project:** `android-native/` (`AppCheckNative`, Java 17, `compileSdk 35`, `minSdk 30`).
- **UI Bundling:** Gradle task `bundleAppCheckUi` builds `frontend/` with `--base /mobile/` and `VITE_BUNDLED_ANDROID=1`, embedding assets cleanly via `WebViewAssetLoader`.
- **Native Capabilities:** Safe `ACTION_OPEN_DOCUMENT` APK picking, `InstalledPackages.java`, `LocalReview.java`, USB/hosted connection toggle, and Android printing.

---

## 4. Database Architecture

Managed by SQLAlchemy 2.0 and Alembic (`backend/migrations/`, current head `20261224_0009`):
- **`scans`**: Core upload record, metadata, `risk_score`, `risk_grade`, `risk_level`, `scan_completeness`.
- **`scan_engines`**: Independent engine execution telemetry (`mobsf`, `androguard`, `quark`).
- **`findings`**: Deduplicated findings preserving `contributing_engines_json`, `fingerprint`, `affected_component`, `affected_class`, `affected_method`, `permission_name`, `references_json`, and `evidence`.
- **`scan_permissions`**: Informational declared permissions and static API correlation records (`granted=None`, `runtime_observed=False`).
- **`finding_relationships`**: Evidence-backed edges connecting finding IDs with `is_inferred` and explicit reason text.

---

## 5. Multi-Engine APK Scanning Flow

1. **Pre-flight & Upload (`POST /api/v1/scans`):** Rejects with `503` only if all analysis engines (`mobsf`, `androguard`, `quark`) are unavailable. Enforces filename, ZIP safety, SHA-256 hashing, and upload size limits before storing `<UPLOAD_DIR>/<sha256>.apk`.
2. **Dispatch:** Enqueues `app.workers.scan_worker.run_scan` on Redis RQ (`appcheck`), or falls back to FastAPI `BackgroundTasks` when `SYNC_FALLBACK=true`.
3. **Orchestration (`services/orchestrator.py`):**
   - Executes `MobsfScannerAdapter`, `AndroguardScannerAdapter`, and `QuarkScannerAdapter` concurrently in isolated execution contexts.
   - Records each engine's independent outcome (`COMPLETED`, `FAILED`, `UNAVAILABLE`).
   - Normalises, deduplicates without severity inflation, merges informational permissions, correlates finding relationships, and computes deterministic score/grade/completeness.
   - Marks scan `Completed` (`3/3`), `Partial` (`1-2/3`), or `Failed` (`0/3`).
4. **Presentation:** Frontend displays scan overview, score/grade/completeness, three independent engine status cards, filterable findings, interactive High/Medium/Low relationship graph, and separated privacy & permissions table.
