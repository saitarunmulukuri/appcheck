# AppCheck Scanning Architecture

AppCheck is a general-purpose, defensive Android APK static security inspection platform built around three independent analysis engines: **MobSF**, **Androguard**, and **Quark Engine**. Uploaded APKs are treated strictly as untrusted static artifacts and are never installed or executed.

## End-to-End Pipeline

```mermaid
flowchart LR
    U["User Uploads APK"] --> API["FastAPI API (/api/v1/scans)"]
    API --> VAL["Archive & Path Validation + SHA-256"]
    VAL --> DBQ["PostgreSQL / SQLite Scan Record (Queued)"]
    DBQ --> RQ["Redis + RQ Worker (or Sync Fallback)"]
    RQ --> ORCH["Three-Engine Orchestrator"]
    ORCH --> MOB["MobSF REST Adapter"]
    ORCH --> AG["Androguard In-Process Adapter"]
    ORCH --> QK["Quark Engine Subprocess Adapter"]
    MOB --> NORM["Unified Normaliser & Fingerprint Deduplication"]
    AG --> NORM
    QK --> NORM
    NORM --> CORR["Evidence-Based Finding Correlation"]
    NORM --> PERM["Informational Permission Inventory"]
    CORR --> RISK["Deterministic Risk Scoring (0-100 / A-F)"]
    PERM --> UI["React UI & Report"]
    RISK --> UI
```

## Orchestration and Fault Isolation

- All three registered engines (`mobsf`, `androguard`, `quark`) are dispatched concurrently via `ThreadPoolExecutor` in `backend/app/services/orchestrator.py`.
- Database state (`ScanEngineExecution` in `scan_engines`) is initialized on the main orchestrator session before parallel execution and persisted after engine results resolve so SQLite/PostgreSQL transactions stay single-writer safe.
- Every engine independently records its lifecycle state:
  - `PENDING`
  - `RUNNING`
  - `COMPLETED`
  - `FAILED`
  - `UNAVAILABLE`
  - `SKIPPED`
- Failure or unavailability of one engine never prevents the remaining engines from completing:
  - **3/3 engines completed** -> `ScanStatus = Completed`, `scan_completeness = "complete"`.
  - **1–2/3 engines completed** -> `ScanStatus = Partial`, `scan_completeness = "partial"`.
  - **0/3 engines completed** -> `ScanStatus = Failed`, `scan_completeness = "incomplete"`.

## Asynchronous Execution Model

```mermaid
sequenceDiagram
    participant Client as Web / Android UI
    participant API as FastAPI Backend
    participant Redis as Redis / RQ Queue
    participant Worker as Scan Worker
    participant Engines as MobSF + Androguard + Quark

    Client->>API: POST /api/v1/scans (APK upload)
    API->>API: Validate ZIP entries, manifest, size & compute SHA-256
    API->>Redis: Enqueue run_scan(scan_id)
    API-->>Client: 202 Accepted (Queued)
    Worker->>Engines: Execute independent adapters with timeouts
    Engines-->>Worker: Per-engine ScannerResult (findings, permissions, telemetry)
    Worker->>Worker: Normalise, deduplicate, correlate, score
    Client->>API: Poll GET /api/v1/scans/{scan_id}
    Client->>API: Fetch /engines, /findings, /permissions, /graph, /summary
```

## Security Controls Applied

- Uploaded filenames reject directory separators and path traversal (`..`).
- APK archives are validated via `apk_validation.inspect_apk()` before storage: encrypted entries, ZIP path traversal (`/` or `..`), excessive entry counts (`MAX_ZIP_ENTRIES`), and uncompressed zip-bomb sizes (`MAX_ZIP_UNCOMPRESSED_BYTES`) are rejected before any scanner opens the file.
- Quark Engine executes in a child process (`shell=False`) with OS-level timeout (`ENGINE_TIMEOUT_SECONDS`) and isolated temporary directories.
- No uploaded APK code is ever executed on the host or connected devices.
