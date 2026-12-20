# Render sync-parsing fallback report

## Implemented

- `SYNC_FALLBACK` setting (default `false`). When true, `POST /api/v1/evidence`
  processes the import inline (parse, correlate, flag) instead of enqueuing an RQ job.
  Local development keeps the real worker (`SYNC_FALLBACK` unset/false).
- `render.yaml`: the worker service was removed (Render's free plan rejects worker
  services) and the web service sets `SYNC_FALLBACK=true`.
- Tests cover both paths: the async path still enqueues (`test_import_stores_hash_custody_and_enqueues`)
  and the sync path completes inline with no job (`test_import_sync_fallback_processes_inline`).

## Raw checks

```
pytest                 123 passed, 1 skipped, 1 warning
ruff check .           All checks passed!
ruff format --check .  88 files already formatted
mypy app               Success: no issues found in 61 source files
```

## Verified on the public URL (key never printed)

```
POST https://payshield-api-ty0x.onrender.com/api/v1/evidence
{"id":"b8496c4c-...","sha256":"f3289d9c...","status":"Completed","row_count":2, ...}

GET .../evidence/{id}/transactions -> 2 rows (counterparty "Shop A", amount_minor 10000, ...)

GET .../evidence/{id}/flags
[{"rule_id":"missing_confirmation","rule_title":"Missing bank confirmation",
  "recommendation":"Verify with your bank statement before treating this payment as settled.",
  "confidence":"Low","evidence":"No counterpart found for reference R1001", ...}]

DELETE .../evidence/{id} -> HTTP 204
```
