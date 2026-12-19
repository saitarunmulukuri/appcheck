# Multi-task run summary

## Latest run (risk level, reconciliation, mobile page)

| Item | Status | Evidence |
|---|---|---|
| A - Risk level + summary endpoint, stuck-scan reconciliation, "unknown" versions, build-cache prune | **Done** | `docs/phase-reports/item-A-risk-and-reconcile.md`; commit `2f72735` |
| B - Mobile-first demo page (upload, status, list, detail with risk, findings filter, report view), Vite proxy, `docs/DEMO.md` | **Done** | `docs/phase-reports/item-B-mobile-demo.md`; commit `65ba2ca` |

Item A results: InsecureBankv2 -> Medium risk (2 High, 6 triggering findings);
OVAA -> High risk (4 High, 4 triggering findings). Worker startup logged
"Reconciled 0 stuck scan(s) as Failed". `docker builder prune -f` reclaimed 3.895 GB
of cache only; no image, container or volume was pruned.

Item B results: ESLint, Prettier, TypeScript, 5 Vitest tests and the Vite build pass.
Vite listens on all interfaces and proxies `/api` and `/health`; only port 5173 is
reachable from the phone.

## Previous run

| Task | Status | Commit |
|---|---|---|
| 1 - Real smoke tests and Phase 4 proof | Done | `d61e96c` |
| 2 - Phase 5 persistence and scan management | Done | `0b0a3ed` |
| 3 - Phase 6 findings extraction | Partly done (structure study only) | `8892df4` |

## This run (2026-12-19, continuation)

| Item | Status | Evidence |
|---|---|---|
| 0 - Skipped test explained; DVBA/InsecureShop URLs and SHA-256 recorded | **Done** | Answer in the chat; hashes also in `docs/results-for-ppt.md` |
| 1 - Finish Task 3 (Phase 6) | **Done** | `docs/phase-reports/task-3.md`; commit `b3c9c04` |
| 2 - React demo page (Task 5) | **Done** | `docs/phase-reports/item-2-demo-page.md`, `docs/DEMO.md`; commit `6cdadea` |
| 3 - `docs/results-for-ppt.md` | **Done** | Real DB values; commit `4a9bdde` |
| 4 - Revised scope + evidence module plan | **Done** | `PROJECT_SPEC.md` section 16 (outside the repo, edited as instructed), `docs/evidence-module-plan.md`; commit `408ffbe` |
| 5 - Payment rules catalogue | **Done** | `docs/payment-rules.md`, `docs/phase-reports/item-5-payment-rules.md`; commit `7e7cb25` |

## Item 0 details

- Skipped test: `tests/test_postgres_migration.py::test_alembic_upgrade_head_on_fresh_postgres`.
  Reason: it needs `PAYSHIELD_TEST_POSTGRES_URL` (a live Postgres); it passed when run
  against the scratch database `payshield_migration_check` (`1 passed in 0.21s`).
- Damn Vulnerable Bank v1.1.0:
  `https://github.com/rewanthtammana/Damn-Vulnerable-Bank/releases/download/v1.1.0/dvba_v1.1.0.apk`,
  SHA-256 `76c308fac6a655a3534771777780e004feb1d91be032857768c891b2baf40ba6`.
- InsecureShop v1.0:
  `https://github.com/hax0rgb/InsecureShop/releases/download/v1.0/InsecureShop.apk`,
  SHA-256 `a83298ae4a37fcab8101e8b41e513dd2199af71a94ea537d556a318e07d4d1bd`.

## Item 1 details

- Finding model + migration `0003`, normalisers in `app/scanners/`, idempotent
  `replace_findings()` at the Processing findings stage, `GET .../findings` (severity
  filter, pagination, counts) and `GET .../report`.
- Real severity counts in the DB: InsecureBankv2 34 findings (H 2, M 4, L 25, Info 3);
  OVAA 21 findings (H 4, M 12, L 5).
- Three spot-checks (WebView rule file/lines, debug-certificate finding, dangerous
  permission) matched the raw JSON exactly.
- Known limitation recorded: a worker killed mid-scan can leave a scan in an active
  status (RQ moves the job to FailedJobRegistry but the DB row is not reconciled).

## Item 2 details

- Upload form, live status (3 s refresh), scans table, findings table with severity
  filter; real API only; CORS limited to `http://localhost:5173` (verified: allowed
  origin receives the header, `http://evil.example` does not).
- Frontend: ESLint, Prettier, TypeScript, 2 Vitest tests and the Vite build all pass.

## Item 3 details

Table taken from the database and stored reports, not estimated:
OVAA 37.2 s / 718,030 B / 4 High / 12 Medium / 5 Low; InsecureBankv2 18.4 s /
792,308 B / 2 High / 4 Medium / 25 Low / 3 Info; Damn Vulnerable Bank 0.8 s /
686,414 B / 3 High / 8 Medium / 5 Low; InsecureShop 0.7 s / 453,005 B /
8 High / 12 Medium / 5 Low. Caveat kept visible: the two sub-second scans are rescans
of APKs already analysed by the same MobSF instance, so their durations are not
representative; their reports are complete.

## Final quality gate

```
pytest                 66 passed, 1 skipped
ruff check .           All checks passed!
ruff format --check .  52 files already formatted
mypy app               Success: no issues found in 38 source files
```

## Final state

Commits this run: `b3c9c04`, `6cdadea`, `4a9bdde`, `408ffbe`, `7e7cb25` (plus this docs
commit). Git working tree clean.

Containers: `payshield-backend-1`, `payshield-worker-1`, `payshield-redis-1`,
`payshield-mobsf-1`, `payshield-postgres-1`. Unrelated containers untouched.

Free space: C: 3.6 GB, D: 13.58 GB (C: stayed above the 1.5 GB stop limit throughout).
