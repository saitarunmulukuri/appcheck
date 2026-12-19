# UI restyle report

Design source: the written brief. `docs/design/ui-concept.png` does not exist in the
repository (there is no `docs/design` folder), so no image was consulted; the layout
follows the text specification exactly.

## Backend addition

`GET /api/v1/config` returns `{"max_apk_size_bytes": 314572800}` (nothing secret),
read by the upload card for its "Max 300 MiB" note. One new test.

## Frontend

- Light theme: navy header bar (`#0d1b33`) with shield logo, "PayShield" and the
  subtitle "Android APK Security Analyser"; light grey page background; white cards
  with rounded corners and soft borders; blue primary buttons; no gradients, purple
  or glow.
- Severity colours: Critical red, High orange, Medium yellow, Low green, Info grey,
  used as chips and count tiles.
- Screens: upload card (dashed drop area, cloud icon, real file name/size,
  "Ready to analyse", "Start analysis", real limit note); scan progress (badge
  Queued/In progress/Completed/Failed, vertical step list with ticks and an
  indeterminate spinner, real polling, no percentage bar, no invented logs);
  phone results (risk badge, severity tiles, finding cards with recommended fix,
  severity filter); desktop dashboard (Dashboard/Scans tabs, stat cards, findings
  table with Severity/Finding/Category/Confidence/File/Recommended fix, count chips,
  search box, Export Report); footer "Indicative results. Static analysis only."
- Empty and error states everywhere; "unknown" for missing versions; no fake numbers.
- Mobile-first: single column from 360 px, cards on phones, table from `md`,
  no horizontal scrolling, 44 px minimum tap targets.

## Checks (raw)

Frontend (in `frontend/`):

```
ESLint          exit: 0
Prettier        All matched files use Prettier code style!
TypeScript      exit: 0
Vitest          Test Files  4 passed (4)   Tests  11 passed (11)
Vite build      dist/index.html                   0.52 kB │ gzip:  0.32 kB
                dist/assets/index-Bx4R6KRW.css  14.48 kB │ gzip:  3.61 kB
                dist/assets/index-x00NNfcF.js  212.60 kB │ gzip: 65.30 kB
                ✓ built in 2.85s
```

Backend:

```
ruff check .           All checks passed!
ruff format --check .  58 files already formatted
mypy app               Success: no issues found in 42 source files
pytest                 74 passed, 1 skipped
```

## Disk

```
Before (backend build):  C 3.43 GB   D 13.57 GB
After compose up:        C 3.43 GB   D 13.57 GB
Before frontend checks:  C 3.42 GB   D 13.57 GB
After frontend build:    C 3.42 GB   D 13.57 GB
```

No Playwright or browsers were installed. Old page components superseded by the
restyle were deleted (`HomePage`, `ScanDetailPage`, `FindingsList`, `RiskBadge`).
