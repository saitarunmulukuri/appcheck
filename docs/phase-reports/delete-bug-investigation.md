# Delete bug investigation + queued scan check (2026-12-20)

## "Being queued" - which environment?

Checked the local API (`GET /api/v1/scans`, real output):

```
total scans: 5
23839963-... | Completed | valid6.apk
dbae64b3-... | Completed | PayShield-debug (1).apk
4cfd221a-... | Completed | Damn-Vulnerable-Bank-v1.1.0.apk
f6a351dc-... | Completed | InsecureBankv2-v3.apk
819fe840-... | Completed | OVAA-1.0.0-app-debug.apk

STILL QUEUED/ACTIVE LOCALLY: none
```

Every local scan is Completed - including PayShield-debug (1).apk. So the
"being queued" scan was on the **public link**, where APK scans queue forever
(no MobSF/worker). The earlier public scan `8b843577-0333-4203-8847-80bdc7d5b4bd`
(PayShield-debug.apk) is the known example (`"status":"Queued"` on Render).

Note: `valid6.apk` shows `package_name: "Failed"` - that is MobSF's own value for
the deliberately fake fixture APK, not a PayShield bug.

## Delete bug - could not reproduce; frontend wiring is correct

- The frontend handler awaits `DELETE /api/v1/scans/{id}`, surfaces errors, and
  refetches the list from the server (no optimistic local-only removal).
- New regression test (`App.test.tsx`): click Remove -> asserts the DELETE went to
  `/api/v1/scans/scan-1` -> asserts the list endpoint was called again after the
  delete. It passes.
- Backend: `test_scan_management.py` already asserts that after DELETE the row,
  APK and report are gone and `GET` returns 404.

Most likely explanation for what was seen: the **two separate databases**. A delete
on the public site does not touch the local database (and the reverse). Checking
"via the API directly" against the other environment would show the row still
there. Needs the exact scan id and the environment where it was deleted to
confirm.

## Raw checks

```
Frontend  Vitest (App): 3 passed
Backend   pytest: 131 passed, 1 skipped
```
