# Item C report - remove APKs, clean home, diff column, transaction import

## Frontend

- **Remove APKs**: `Remove` on Apps cards and `Delete` on Scans rows/cards; calls
  `DELETE /api/v1/scans/{id}` after a confirm, then refreshes (and clears the selection
  when the removed scan was open).
- **Home screen**: the dashboard no longer auto-selects the latest scan or shows stat
  cards; it shows the upload card, the progress/results of the scan you open, and an
  empty state. The `StatCards` component was removed.
- **Diff column**: `lib/diff.ts` compares the selected scan's findings with the previous
  scan of the same app (key: title + file path; `New` / `Changed` (severity differs) /
  `Unchanged`). Shown in the desktop findings table and as a chip on phone cards. A dash
  appears when there is no previous scan.
- **Transactions**: new Evidence tab - import a CSV statement from a payment app or
  bank, see imports with status/row counts, open one to see transactions with direction,
  counterparty and minimum-amount filters, plus the chain-of-custody log.

## Backend (Evidence E1-E2)

- Models `EvidenceImport`, `CustodyEvent` (append-only) and `Transaction`; migration
  `20261219_0004` (applied live: `20261219_0004 (head)`).
- `csv_parser.py`: delimiter/encoding/BOM handling, header aliases, day-first dates with
  a month-first fallback, paise amounts via `Decimal` (never floats), direction from
  debit/credit columns, words or sign, per-row confidence.
- `POST /api/v1/evidence` (202), `GET /api/v1/evidence`,
  `GET /api/v1/evidence/{id}`, `.../custody`, `.../transactions` with filters.
- RQ job `parse_evidence` stores transactions, updates the row count and appends a
  `parsed` custody event; failures mark the import `Failed` and append `parse_failed`.

## Live proof (stack running)

```
POST /api/v1/evidence -> 202
{"id":"b7d48767-...","sha256":"0c0246df...","status":"Queued", ...}

after the worker:
{"id":"b7d48767-...","status":"Completed","row_count":3, ...}

custody:
[{"action":"imported","detail":"sha256=0c0246df... size=238 file=demo_statement.csv"},
 {"action":"parsed","detail":"rows=3 skipped=0 source=PhonePe"}]

GET .../transactions?direction=credit&min_amount=10000
{"items":[{"counterparty":"Swiggy","amount_minor":123450,"upi_reference":"123456789012", ...}],"total":1}

GET .../transactions?counterparty=ramesh
{"items":[{"counterparty":"Ramesh Kumar","amount_minor":5000, ...}],"total":1}
```

## Checks (raw)

```
Backend
pytest                 90 passed, 1 skipped, 1 warning
ruff check .           All checks passed!
ruff format --check .  68 files already formatted
mypy app               Success: no issues found in 49 source files

Frontend
ESLint                 exit: 0
Prettier               All matched files use Prettier code style!
TypeScript             exit: 0
Vitest                 Test Files  7 passed (7) - Tests  23 passed (23)
Vite build             dist/assets/index-BYN8mH_Q.js  222.93 kB │ gzip: 67.61 kB
                       ✓ built in 3.04s
```

## Disk

```
Before this batch:  C 3.41 GB   D 13.57 GB
After builds:       C 3.51 GB   D 13.57 GB
```
C: never dropped below 1.5 GB.

## Honest limitations

- The parser cannot know a statement's direction when the file has no type column;
  positive amounts default to credit. Real formats may need alias additions.
- PDF statements are not supported yet (CSV only, `415` otherwise).
- The import limit reuses `MAX_APK_SIZE_BYTES` for now; a separate evidence limit is a
  later refinement.
- Extracting data directly from a payment app's storage is the E5 research phase (own
  device only, may end in a documented negative result); the app analyses exported
  statements.
