# AppCheck Three-Engine Testing Results

This document records the exact commands, test suites, fixtures, and live-infrastructure status verified on the implemented three-engine pipeline.

## Summary of Test Suites Executed

| Suite | Command | Result | Notes |
| --- | --- | --- | --- |
| Backend Lint | `.\.venv\Scripts\ruff.exe check .` (from `backend/`) | **Passed** (`All checks passed!`) | Covers all 102 Python files |
| Backend Format | `.\.venv\Scripts\ruff.exe format --check .` | **Passed** (`102 files already formatted`) | Verified after final edit |
| Backend Types | `.\.venv\Scripts\mypy.exe app` | **Passed** (`no issues found in 73 source files`) | Strict typing mode |
| Backend Pytest | `.\.venv\Scripts\pytest.exe -rA` | **118 passed, 1 skipped** (`25.62s`) | `test_postgres_migration.py` skipped (`APPCHECK_TEST_POSTGRES_URL` unset) |
| Frontend Format | `npm --prefix frontend run format:check` | **Passed** | Prettier check across all frontend files |
| Frontend Lint | `npm --prefix frontend run lint` | **0 errors** (1 pre-existing warning in `SeverityChip.tsx`) | Verified after final edit |
| Frontend Types | `npm --prefix frontend run typecheck` | **Passed** (`tsc --noEmit`, 0 errors) | Includes `@xyflow/react` typed graph component |
| Frontend Tests | `npm --prefix frontend run test -- --run` | **22 passed test files, 78 passed tests** | Includes `ThreeEnginePanels.test.tsx` (5 tests) |
| Frontend Build | `npm --prefix frontend run build` | **Passed** (`✓ built in 5.07s`) | Vite production bundle verified |
| Android Debug Build | `.\gradlew.bat assembleDebug --no-daemon` (`ANDROID_HOME` set to SDK 35) | **Passed** (`BUILD SUCCESSFUL in 27s`, 36 tasks) | Bundles updated React UI into `android-native/app/build/outputs/apk/debug/app-debug.apk` (1,240,518 bytes) |

## Engine-by-Engine Verification Details

### 1. MobSF (`mobsf`)
- **Automated Unit / Protocol / Adapter Tests:** Passed against HTTP `MockTransport` and `mobsf_ovaa_excerpt.json` (`test_mobsf_client.py`, `test_normaliser.py`, `test_engines_and_correlation.py`, `test_scan_worker.py`). Verified upload, scan, report parsing, error handling (`UNAVAILABLE` / `FAILED`), secret non-leakage, and partial-scan fault isolation when MobSF fails.
- **Live MobSF Service Status:** **PASSED (Live Docker Compose)** — Running `opensecurity/mobile-security-framework-mobsf:v4.7.1` with PostgreSQL 16, Redis 7.4.2, FastAPI backend, and RQ worker. `/health/ready` returned `{"status": "ready", "checks": {"database": "ok", "redis": "ok", "mobsf": "ok"}}`.

### Live Integrated 3-Engine Scan (`synthetic_sample.apk`)
- **Scan ID:** `5709a9cd-46be-405b-afaf-46336fb953a6`
- **Overall Status:** `Completed` (`scan_completeness = "complete"`, `score = 25`, `grade = F`)
- **Per-Engine Results:**
  - `mobsf` (`v4.7.1`): `COMPLETED`, `2980 ms`, `9` findings
  - `androguard` (`4.1.4`): `COMPLETED`, `14 ms`, `6` findings
  - `quark` (`26.12.1`): `COMPLETED`, `1416 ms`, `2` findings
- **On-Device Verification:** Confirmed displaying all 3 running engines on the connected Android phone (`f33f929f`) via `adb reverse tcp:8010 tcp:8000`.

### 2. Androguard (`androguard==4.1.4`)
- **Real APK Execution Verified:**
  1. **Compiled synthetic fixture (`backend/tests/fixtures/synthetic_sample.apk`, 3,129 bytes):** `EngineStatus.COMPLETED` (`4.1.4`, 63 ms), extracting metadata, `debuggable`, `allowBackup`, `usesCleartextTraffic`, `SyncService` exposure, `WebSettings.setJavaScriptEnabled`, `Cipher.getInstance` + `AES/ECB/PKCS5Padding`, and 3 permissions.
  2. **Compiled debug Android app (`android-native/app/build/outputs/apk/debug/app-debug.apk`, 1,240,518 bytes):** `EngineStatus.COMPLETED` (1,405 ms, 0 errors), extracting `com.payshield.nativeapp`, 1 declared permission (`INTERNET`), and 2 findings (`android:debuggable="true"` and WebView JS configuration).

### 3. Quark Engine (`quark-engine==26.12.1`)
- **Official Rule Dataset:** `285` JSON behavior rules cloned via `freshquark.exe` from `https://github.com/quark-engine/quark-rules` to `C:\Users\ABC\.quark-engine\quark-rules\rules`.
- **Real APK Execution Verified:** Executed end to end via `subprocess.run(..., shell=False)` across all 285 rules:
  1. **`synthetic_sample.apk`:** `EngineStatus.COMPLETED` (4,686 ms, `rule_count=285`, `skipped_rules=0`), matching `00001.json` and `00269.json` at `100%` sequence/register confidence targeting `MainActivity->runDemo`.
  2. **`app-debug.apk` (`1,240,518` bytes):** `EngineStatus.COMPLETED` (5,250 ms, `rule_count=285`, 0 errors), normalizing 72 behavioral indicators (`needs_manual_review`, labelled as behavior indicators rather than malware).
- **Verified Edge Cases:**
  - Unavailability (`EngineStatus.UNAVAILABLE`) when rules directory is missing/empty.
  - Hard timeout (`subprocess.TimeoutExpired`) and subprocess crash (`returncode != 0`) converted cleanly to `EngineStatus.FAILED`.
  - Corrupt/invalid APK rejected cleanly as `EngineStatus.FAILED`.

## Database Migration Status

- **Current Head Revision:** `20261224_0009` (`backend/migrations/versions/20261224_0009_three_engine_analysis.py`).
- **Verified Scenarios (`tests/test_migrations.py`):**
  - Fresh SQLite upgrade from base to `head` (`20261224_0009`).
  - Upgrade from `20261219_0007` and `20261222_0008` preserving existing `scans` and `findings` records.
  - Reversible downgrade back to `20261222_0008`.
- **PostgreSQL Live Migration Check:** Skipped locally because `APPCHECK_TEST_POSTGRES_URL` is not configured.

## Remaining Notes

1. **Play Store Split APKs:** Installed apps distributed as split APKs cannot be staged as a single complete APK from `InstalledPackages.java`; use **Choose standalone .apk** for those.
2. **USB Port Forwarding Persistence:** Re-run `adb reverse tcp:8010 tcp:8000` if the `adb` daemon restarts or the USB cable is reconnected.
3. **PostgreSQL Migration Unit Test:** `test_postgres_migration.py` stays skipped locally unless `APPCHECK_TEST_POSTGRES_URL` is configured (Compose PostgreSQL itself upgraded cleanly to `20261224_0009` on container startup).
