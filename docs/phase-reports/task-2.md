# Task 2 report - Phase 5: persistence and scan management

## PostgreSQL

Added `postgres:16-alpine` to `docker-compose.yml`:
- Named volume `payshield-postgres-data` (`/var/lib/postgresql/data`)
- No host port: `docker inspect payshield-postgres-1 --format '{{json .NetworkSettings.Ports}}'`
  returns `{"5432/tcp":null}`
- Memory limit `512M`: `docker inspect ... --format '{{.HostConfig.Memory}}'` returns `536870912`
- Internal network only; `DATABASE_URL` now points at
  `postgresql+psycopg://payshield:<secret>@postgres:5432/payshield`
- SQLite remains the database for unit tests.

Disk after the pull (compose up):
```
Name UsedGB FreeGB
---- ------ ------
C    243.92   6.09
D     65.32  13.58
```

Alembic on the main Postgres database:
```
20261219_0002 (head)
INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
INFO  [alembic.runtime.migration] Will assume transactional DDL.
```

### Migration on a fresh Postgres database

Scratch database `payshield_migration_check`, then:
```
docker compose exec -T -e PAYSHIELD_TEST_POSTGRES_URL=<scratch-url> backend python -m pytest tests/test_postgres_migration.py -v

tests/test_postgres_migration.py .                                       [100%]
1 passed, 1 warning in 0.21s
```
The test drops/recreates the `public` schema, runs `alembic upgrade head`, checks the
`scans` columns include the new metadata fields, and asserts
`alembic_version = 20261219_0002`.

## App metadata extraction (migration 0002)

Real MobSF report keys confirmed against the InsecureBankv2 report: `app_name`,
`package_name`, `version_name`, `version_code` (top level). The worker stores them only
when present; otherwise the columns stay null.

Live result after a real scan:
```
{"scan_id":"d84ea439-b876-46b6-b0a8-ad0935d32d50", ... "status":"Completed","application_name":"InsecureBankv2","package_name":"com.android.insecurebankv2","version_name":"2.0","version_code":2, ...}
```
OVAA: `application_name` "Oversecured Vulnerable Android App",
`package_name` "oversecured.ovaa", `version_name` "1.0", `version_code` 1.

## List endpoint

`GET /api/v1/scans?page=&page_size=&status=&sort=`

```
GET /api/v1/scans?page=1&page_size=1
{"items":[{"scan_id":"34eb4914-cf58-40a6-ab6a-1f107db5e383", ..., "application_name":"Oversecured Vulnerable Android App", ...}],"total":2,"page":1,"page_size":1}

GET /api/v1/scans?status=Completed&page_size=1
{"items":[{...OVAA...}],"total":2,"page":1,"page_size":1}

GET /api/v1/scans?sort=created_at&page_size=10
{"items":[{"scan_id":"d84ea439-...","created_at":"2026-12-19T11:20:43.305550Z", ...}, {"scan_id":"34eb4914-...","created_at":"2026-12-19T11:21:14.698666Z", ...}],"total":2,"page":1,"page_size":10}

GET /api/v1/scans?page_size=101
{"detail":[{"type":"less_than_equal","loc":["query","page_size"],"msg":"Input should be less than or equal to 100","input":"101","ctx":{"le":100}}]}
HTTP 422
```

## Delete endpoint

`DELETE /api/v1/scans/{scan_id}` - verified live against the Postgres stack and MobSF
v4.7.1 (its `delete_scan` API exists in the installed version's `urls.py`).

```
## BEFORE DELETE
mobsf md5 present: True
/data/reports/d84ea439-b876-46b6-b0a8-ad0935d32d50.json
/data/uploads/771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e.apk

## DELETE
HTTP 204

## AFTER DELETE
GET /api/v1/scans/d84ea439-... -> {"detail":"Scan not found"} HTTP 404
files check done
mobsf md5 present: False
```

Unit tests (`tests/test_scan_management.py`): delete removes row/APK/report and calls
MobSF's delete with the report's md5; unknown ID -> 404; a shared APK is kept while
another scan still references it.

## Quality gate

```
ruff check .           All checks passed!
ruff format --check .  37 files already formatted
mypy app               Success: no issues found in 26 source files
pytest                 51 passed, 1 skipped
```
The skipped test is the Postgres migration test, which requires
`PAYSHIELD_TEST_POSTGRES_URL` (run above against the live Postgres).
