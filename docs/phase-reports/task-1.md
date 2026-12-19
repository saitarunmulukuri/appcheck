# Task 1 report - Real smoke tests and Phase 4 proof

All commands run on 2026-12-19 from `D:\CoE Internship\PhonePe-Report\payshield`.

## a) Real APK scans through the live API and worker

### InsecureBankv2-v3.apk

Command:
```
curl -s -F 'file=@D:\authorised-apks\InsecureBankv2-v3.apk' http://127.0.0.1:8000/api/v1/scans
```
Response:
```
{"scan_id":"3654282f-23c3-4d98-885b-b284d43e390a","sha256":"771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e","filename":"InsecureBankv2-v3.apk","size_bytes":3632378,"status":"Queued","created_at":"2026-12-19T11:02:13.652092","updated_at":"2026-12-19T11:02:13.652092"}
```
Status transitions:
```
[16:32:13] status=Queued
[16:32:18] status=Scanning
[16:32:39] status=Completed
```
Final record:
```
{"scan_id":"3654282f-23c3-4d98-885b-b284d43e390a","sha256":"771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e","filename":"InsecureBankv2-v3.apk","size_bytes":3632378,"status":"Completed","created_at":"2026-12-19T11:02:13.652092","updated_at":"2026-12-19T11:02:36.704640"}
```
Total scan time: 23.05 s (11:02:13.65 -> 11:02:36.70).
Hashes: SHA-256 `771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e`,
MD5 `0bb3788ed48ab0960109c39a98923445`.
Raw report: `/data/reports/3654282f-23c3-4d98-885b-b284d43e390a.json` - 808,648 bytes.

### OVAA-1.0.0-app-debug.apk

Command:
```
curl -s -F 'file=@D:\authorised-apks\OVAA-1.0.0-app-debug.apk' http://127.0.0.1:8000/api/v1/scans
```
Response:
```
{"scan_id":"01bbac7c-2aa3-4cf6-8d6f-b46463421b0e","sha256":"073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233","filename":"OVAA-1.0.0-app-debug.apk","size_bytes":5538628,"status":"Queued","created_at":"2026-12-19T11:02:46.252383","updated_at":"2026-12-19T11:02:46.252383"}
```
Status transitions:
```
[16:32:46] status=Queued
[16:32:51] status=Scanning
[16:33:21] status=Completed
```
Final record:
```
{"scan_id":"01bbac7c-2aa3-4cf6-8d6f-b46463421b0e","sha256":"073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233","filename":"OVAA-1.0.0-app-debug.apk","size_bytes":5538628,"status":"Completed","created_at":"2026-12-19T11:02:46.252383","updated_at":"2026-12-19T11:03:20.353308"}
```
Total scan time: 34.10 s (11:02:46.25 -> 11:03:20.35).
Hashes: SHA-256 `073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233`,
MD5 `fa38cb80b14a0bb93084de8ee442afdd`.
Raw report: `/data/reports/01bbac7c-2aa3-4cf6-8d6f-b46463421b0e.json` - 718,030 bytes.

## b) The 35 tests, grouped

Configuration (3): `test_default_apk_limit_is_300_mib`,
`test_production_requires_mobsf_key`, `test_production_accepts_a_mobsf_key`.

Health (1 at the time of the run): `test_live_health`.

MobSF client (5): `test_upload_sends_key_and_returns_hash`,
`test_upload_without_hash_raises`, `test_scan_and_report_use_authorization_header`,
`test_http_error_raises_without_leaking_key`, `test_invalid_report_json_raises`.

Scan worker (6): `test_run_scan_completes_and_stores_raw_report`,
`test_run_scan_marks_failed_when_mobsf_fails`, `test_run_scan_fails_when_stored_apk_is_missing`,
`test_run_scan_ignores_unknown_scan`, `test_upload_enqueues_scan_job`,
`test_upload_marks_scan_failed_when_queue_unavailable`.

Scans API (20): `test_valid_apk_upload_returns_202_queued`,
`test_sha256_matches_independent_calculation`, `test_uploaded_apk_is_stored_by_hash`,
`test_get_scan_returns_status_and_timestamps`, `test_unknown_scan_id_returns_404`,
`test_wrong_extension_returns_415`, `test_empty_file_returns_422`, `test_non_zip_returns_422`,
`test_corrupt_zip_returns_422`, `test_missing_manifest_returns_422`,
`test_encrypted_archive_returns_422`, `test_oversized_upload_returns_413`,
`test_too_many_entries_returns_422`, `test_oversized_uncompressed_size_returns_422`,
`test_path_traversal_upload_filename_returns_422`, `test_path_traversal_zip_entry_returns_422`,
`test_duplicate_apk_returns_409_with_existing_scan_id`, `test_retry_allowed_after_failed_scan`,
`test_rejected_upload_leaves_no_partial_files`, `test_sqlite_uses_wal_and_busy_timeout`.

Note: after this task's additions (readiness checks, queue-cleanup change) the suite is 39 tests.

## c) Live failure tests

Readiness with everything up:
```
{"status":"ready","checks":{"database":"ok","redis":"ok","mobsf":"ok"}}
HTTP 200
```
With only `payshield-mobsf-1` stopped:
```
docker stop payshield-mobsf-1
payshield-mobsf-1

curl -s -w "HTTP %{http_code}" http://127.0.0.1:8000/health/ready
{"detail":{"status":"unavailable","checks":{"database":"ok","redis":"ok","mobsf":"unavailable"}}}
HTTP 503
```
Scan while MobSF was down (upload valid4.apk):
```
{"scan_id":"d6ab4acd-62a9-450e-b2cf-7f158d8e87cc", ... "status":"Queued", ...}
after the worker attempt:
{"scan_id":"d6ab4acd-62a9-450e-b2cf-7f158d8e87cc","sha256":"a878f691dda3b005258883b6e23818a1628c749a4b95d270ae7f55cdd6937035","filename":"valid4.apk","size_bytes":264,"status":"Failed","created_at":"2026-12-19T11:08:13.956279","updated_at":"2026-12-19T11:08:14.394254"}
no report file
worker error: httpx.ConnectError: [Errno -3] Temporary failure in name resolution
```
After restarting MobSF:
```
mobsf health: healthy
{"status":"ready","checks":{"database":"ok","redis":"ok","mobsf":"ok"}}
HTTP 200
```
Upload with only `payshield-redis-1` stopped:
```
docker stop payshield-redis-1
payshield-redis-1

curl -s -w "HTTP %{http_code}" -F "file=@valid5.apk" http://127.0.0.1:8000/api/v1/scans
{"detail":"The scan queue is unavailable"}
HTTP 503

rows: 0
no stored APK
```
After restarting Redis, the same APK uploads and completes:
```
{"scan_id":"1dcff14b-6f1a-4d06-8286-48a7da0d2b3e", ... "status":"Queued", ...}
{"scan_id":"1dcff14b-6f1a-4d06-8286-48a7da0d2b3e", ... "status":"Completed", ...}
{"status":"ready","checks":{"database":"ok","redis":"ok","mobsf":"ok"}}
HTTP 200
```

## d) Persistence across `docker compose down` / `up -d` (never `-v`)

```
## BEFORE
scan rows: 10
uploads:
8
reports:
4

## docker compose down
 Network payshield-edge Removed
 Network payshield-internal Removed

## docker compose up -d
 Container payshield-mobsf-1 Healthy
 Container payshield-worker-1 Started
 Container payshield-backend-1 Started

## AFTER
scan rows: 10
uploads:
8
reports:
4
```

## e) DIVA alternatives (DIVA itself has no prebuilt APK)

Checked the GitHub releases API first, then downloaded only from the official releases:

| App | Official repo | Asset | Size | SHA-256 |
|---|---|---|---|---|
| Damn Vulnerable Bank | `rewanthtammana/Damn-Vulnerable-Bank` | `dvba_v1.1.0.apk` | 3,784,858 | `76c308fac6a655a3534771777780e004feb1d91be032857768c891b2baf40ba6` |
| InsecureShop | `hax0rgb/InsecureShop` | `InsecureShop.apk` | 4,754,534 | `a83298ae4a37fcab8101e8b41e513dd2199af71a94ea537d556a318e07d4d1bd` |

Download URLs:
- `https://github.com/rewanthtammana/Damn-Vulnerable-Bank/releases/download/v1.1.0/dvba_v1.1.0.apk`
- `https://github.com/hax0rgb/InsecureShop/releases/download/v1.0/InsecureShop.apk`

Both were scanned through the API (never executed):
```
Damn-Vulnerable-Bank: Queued -> Scanning -> Completed  (16:41:23 -> 16:41:38)
InsecureShop:         Queued -> Scanning -> Completed  (16:41:38 -> 16:42:03)
```
