# Item A report - risk level, reconciliation, version display

## 1. Risk level and summary endpoint

Rule (documented in `app/services/risk_service.py`):

- **High** if any Critical finding or 3+ High findings
- **Medium** if any High finding or 5+ Medium findings
- **Low** otherwise

`GET /api/v1/scans/{scan_id}/summary` returns `label: "indicative risk level"`,
`risk_level`, `severity_counts` and `triggering_findings` (id, severity, title).
The level is computed on demand from the findings, so it can never go stale.

Live results:

```
== InsecureBankv2 summary ==
{"scan_id":"f6a351dc-...","label":"indicative risk level","risk_level":"Medium","severity_counts":{"Critical":0,"High":2,"Medium":4,"Low":25,"Info":3},"triggering_findings":[
 {"id":22,"severity":"Medium","title":"Application Data can be Backed up [android:allowBackup] flag is missing."},
 {"id":23,"severity":"Medium","title":"Activity () is not Protected. An intent-filter exists."},
 {"id":24,"severity":"Medium","title":"Broadcast Receiver () is not Protected. An intent-filter exists."},
 {"id":25,"severity":"Medium","title":"Broadcast Receiver () is not Protected. An intent-filter exists."},
 {"id":26,"severity":"High","title":"Application signed with debug certificate"},
 {"id":27,"severity":"High","title":"Certificate algorithm vulnerable to hash collision"}]}

== OVAA summary ==
{"scan_id":"819fe840-...","label":"indicative risk level","risk_level":"High","severity_counts":{"Critical":0,"High":4,"Medium":12,"Low":5,"Info":0},"triggering_findings":[
 {"id":2,"severity":"High","title":"Debug Enabled For App [android:debuggable=true]"},
 {"id":10,"severity":"High","title":"android logging"},
 {"id":11,"severity":"High","title":"android hardcoded"},
 {"id":18,"severity":"High","title":"Application signed with debug certificate"}]}
```

## 2. Stuck-scan reconciliation

`app/workers/reconcile.py` marks scans in Queued/Validating/Scanning/Processing
findings as `Failed` ("The scan worker stopped before finishing") when their id is
not among the live RQ job ids. `app/workers/start.py` is now the worker command: it
reconciles, then starts RQ.

Live startup log:
```
worker-1  | Reconciled 0 stuck scan(s) as Failed
worker-1  | 15:55:47 *** Listening on payshield...
```

## 3. Null version fields

`ScanResponse.version_name` now returns `"unknown"` when null. `version_code` stays
`null` because it is numeric - a made-up code would be dishonest. The UI displays
"unknown" for both (rebuilt page, item B).

## 4. Build-cache cleanup

```
docker builder prune -f   ->  Total: 3.895GB reclaimed (cache only)
docker system df:
TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE
Images          11        11        12.18GB   0B (0%)
Containers      12        10        570.7MB   950.3kB (0%)
Local Volumes   16        12        896.4MB   313.9MB (35%)
Build Cache     0         0         0B        0B
```
No image, container or volume was pruned. The C: npm cache did not exist, so nothing
was deleted on C:.

## Quality gate (raw)

```
pytest                 73 passed, 1 skipped, 1 warning in 2.62s
ruff check .           All checks passed!
ruff format --check .  57 files already formatted
mypy app               Success: no issues found in 41 source files
```

## Disk

C: 3.52 GB free, D: 13.58 GB free after the prune (the freed space stays inside the
Docker VHDX until an administrator compacts it).
