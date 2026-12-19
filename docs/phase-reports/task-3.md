# Task 3 report - Phase 6: real findings extraction

## Implemented

- `Finding` model (`app/models/finding.py`) and migration `20261219_0003` (FK to
  `scans.id` with `ON DELETE CASCADE`, index on `scan_id`).
- Normalisers in `app/scanners/`: `manifest.py`, `code.py`, `permissions.py`,
  `certificate.py`, `secrets.py`, `trackers.py`, orchestrated by `normaliser.py`.
- `app/services/findings_service.py`: `replace_findings()` is idempotent (delete + insert
  in one transaction) and runs at the `Processing findings` stage of the worker.
- Endpoints: `GET /api/v1/scans/{scan_id}/findings` (severity filter, pagination,
  `severity_counts`) and `GET /api/v1/scans/{scan_id}/report` (raw stored JSON).
- Structure study: `docs/mobsf-report-structure.md`.

## Severity mapping (documented in code)

| MobSF | PayShield |
|---|---|
| `high` | High |
| `warning` | Medium |
| `info` | Low (certificate `info` entries skipped - they are positive facts) |
| `hotspot` | Medium, manual review |
| code finding CVSS >= 7.0 / 4.0-6.9 / 0.1-3.9 / 0 or missing | High / Medium / Low / Medium |
| dangerous permission | Low (normal permissions are information only) |
| secrets | Low, confidence Low |
| trackers | Info |

`network_security` has no normaliser: both real reports had empty `network_findings`,
so its item shape could not be verified and no finding is invented for it.

## Quality gate (raw)

```
ruff check .           All checks passed!
ruff format --check .  52 files already formatted
mypy app               Success: no issues found in 38 source files
pytest                 66 passed, 1 skipped, 1 warning in 64.86s (0:01:04)
```

## Finding counts per severity (real APKs, from the database)

Queried via `GET /api/v1/scans/{id}/findings`:

| App | Scan ID | Total | Critical | High | Medium | Low | Info |
|---|---|---|---|---|---|---|---|
| InsecureBankv2 | `f6a351dc-6bcb-4781-9ce9-b0e7c9d6e844` | 34 | 0 | 2 | 4 | 25 | 3 |
| OVAA | `819fe840-d2d4-4ebc-ad6b-8e5d53f02c72` | 21 | 0 | 4 | 12 | 5 | 0 |

Note: for the fresh InsecureBankv2 report MobSF returned empty `version_name` and
`version_code`, so those columns are null; only values actually present are stored.

## Spot-check: three findings against the raw JSON

PayShield findings (from the API):
```
- title=android webview allow file from url | severity=Medium | confidence=High | file=oversecured/ovaa/activities/WebViewActivity.java | evidence={"oversecured/ovaa/activities/WebViewActivity.java": "25,24"}
- title=Application signed with debug certificate | severity=High | confidence=High | file=META-INF certificate | evidence=certificate_findings: Application signed with debug certificate
- title=Dangerous permission: android.permission.READ_EXTERNAL_STORAGE | severity=Low | confidence=High | file=AndroidManifest.xml | evidence=android.permission.READ_EXTERNAL_STORAGE
```
Raw MobSF JSON:
```
RAW code_analysis[android_webview_allow_file_from_url].files:
{"oversecured/ovaa/activities/WebViewActivity.java": "25,24"}
RAW certificate_findings[debug]:
[["high", "Application signed with a debug certificate. Production application must not be shipped with a debug certificate.", "Application signed with debug certificate"]]
RAW permissions[READ_EXTERNAL_STORAGE]:
{"status": "dangerous", "info": "read external storage contents", "description": "Allows an application to read from external storage."}
```
All three match (file path and lines, severity source, dangerous status).

## Fixtures

`backend/tests/fixtures/mobsf_ovaa_excerpt.json` is a trimmed excerpt of a real
MobSF v4.7.1 report for OVAA (SHA-256 `073d87a2...`), documented in
`backend/tests/fixtures/README.md`. Full reports stay out of Git.

## Known limitation

If a worker is killed mid-scan (for example `docker compose up` recreating it), the RQ job
moves to `FailedJobRegistry` (`AbandonedJobError`) but the scan row can stay in an active
status such as `Scanning`. Observed once during this run; the row was deleted and the scan
re-run. Reconciling abandoned jobs is not implemented yet.
