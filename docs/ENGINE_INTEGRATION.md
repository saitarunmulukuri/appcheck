# Engine Integration Guide

AppCheck implements a uniform `ScannerAdapter` protocol (`backend/app/scanners/base.py`) across all analysis engines so findings, timings, versions, errors, and metadata share one consistent contract.

## 1. MobSF (`backend/app/scanners/mobsf/`)

- **Role:** Automated mobile static ruleset, binary/certificate checks, string/secret heuristics, tracker indicators, and MASVS tagging via MobSF REST API.
- **Adapter:** `MobsfScannerAdapter` wraps `MobsfClient` (`upload_apk`, `start_scan`, `fetch_json_report`, `delete_scan`) and readiness checks (`check_mobsf`).
- **Execution & Resilience:**
  - Verifies MobSF availability (`/api/v1/scans` with server-side `MOBSF_API_KEY`) before uploading.
  - Returns `UNAVAILABLE` if unconfigured or unreachable, and `FAILED` if HTTP errors or scan timeouts occur.
  - Preserves original MobSF JSON report on disk (`reports/{scan_id}.json`) and stores normalised findings across `manifest_analysis`, `code_analysis`, `permissions`, `certificate_analysis`, `trackers`, and `secrets`.
  - Extracts declared permissions into informational `PermissionObservation` records.

## 2. Androguard (`backend/app/scanners/androguard/`)

- **Package Version:** `androguard==4.1.4` (`Python 3.12`).
- **Components:**
  - `manifest_analyser.py`: Extracts APK structure (`package_name`, `application_name`, `version_name`, `version_code`, `min_sdk`, `target_sdk`, `dex_files`, `signing_v1/v2/v3`) and inspects `AndroidManifest.xml` + plain-text `res/xml` network security config files (`android:debuggable`, `android:allowBackup`, `android:usesCleartextTraffic`, cleartext/user-CA trust anchors, and unprotected exported activities/services/receivers/providers while excluding standard launcher `MAIN`/`LAUNCHER` entrypoints).
  - `dex_analyser.py`: Uses `AnalyzeAPK()` cross-references (`get_android_api_usage`, `get_xref_from`, `get_strings`) to pinpoint internal app callers referencing WebView configuration APIs (`setJavaScriptEnabled`, `setAllowFileAccessFromFileURLs`, `setAllowUniversalAccessFromFileURLs`, `addJavascriptInterface`), weak cryptographic string literals paired in the same caller method with `Cipher.getInstance` or `MessageDigest.getInstance`, WebView TLS override calls (`SslErrorHandler.proceed`), and dynamic code loading APIs (`DexClassLoader`, `InMemoryDexClassLoader`, `System.load`).
  - `permission_analyser.py`: Extracts declared permissions via `get_permissions()` and `get_details_permissions()`, enriched with static API reference callers (`PERMISSION_API_MARKERS`) without classifying permission declarations as vulnerabilities or runtime usage.

## 3. Quark Engine (`backend/app/scanners/quark/`)

- **Package Version:** `quark-engine==26.12.1` with `dextrace>=26.9.1`.
- **Rule Dataset:** Official `quark-rules` JSON catalog (`285` behavior rules), resolved via `QUARK_RULES_DIR` environment variable or default `~/.quark-engine/quark-rules/rules` (populated locally with `freshquark` and pre-cloned in Docker image `/opt/quark-rules/rules`).
- **Safe Subprocess Execution (`rule_analyser.py` + `runner.py`):**
  - Invoked via `subprocess.run([sys.executable, "-m", "app.scanners.quark.runner", ...], shell=False, timeout=timeout_seconds)` to isolate memory and enforce hard timeouts on large APKs.
  - Verifies rules directory availability beforehand; returns `UNAVAILABLE` if rules are missing or empty, and `FAILED` if APK is corrupt, runner exits non-zero, or timeout expires.
- **Conservative Behavioural Normalisation (`normaliser.py`):**
  - Requires Stage 3+ (`check_item[2]` — both native APIs of a rule present in DEX) to avoid false-positive permission-only matches.
  - Maps Quark confidence percentage (`60%`, `80%`, `100%`) separately from severity (derived conservatively from positive rule score; `<= 0` scores become informational `Info`).
  - All Quark findings are marked `category="behaviour"`, `verification_status="needs_manual_review"`, and explicitly state that matches indicate suspicious behaviour API combinations rather than confirmed malware.

## Adding or Updating Rules Locally

```powershell
# Refresh official Quark rules locally
.\.venv\Scripts\freshquark.exe
```

Inside `backend/Dockerfile`, official rules are cloned at build time into `/opt/quark-rules` with `QUARK_RULES_DIR=/opt/quark-rules/rules`.
