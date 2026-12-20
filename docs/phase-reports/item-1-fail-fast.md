# Item 1 report - fail-fast when the APK scanner is unavailable

## Implemented

- `POST /api/v1/scans` first checks MobSF with the existing authenticated
  readiness probe. When unreachable it returns
  `503 {"detail":"APK scanner unavailable in this deployment - use the local demo"}`
  before reading the upload, so nothing is stored and no scan row is created.
- Unit tests override the probe: unavailable -> 503 with no scan row and no stored
  file; available -> 202 Queued.

## Live proof (local stack, key never printed)

```
MobSF up:   POST /api/v1/scans -> HTTP 202
MobSF down: docker stop payshield-mobsf-1
            POST /api/v1/scans -> HTTP 503
            {"detail":"APK scanner unavailable in this deployment - use the local demo"}
MobSF restarted with docker start payshield-mobsf-1
```

## Raw checks

```
pytest                 125 passed, 1 skipped, 1 warning
ruff check .           All checks passed!
ruff format --check .  89 files already formatted
mypy app               Success: no issues found in 61 source files
```

Frontend unchanged by this item; its checks run with item 2.

## Disk

```
After backend build: C 3.02 GB  D 12.72 GB
```
