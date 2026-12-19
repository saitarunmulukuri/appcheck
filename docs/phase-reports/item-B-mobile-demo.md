# Item B report - mobile-first demo page

## Implemented

- `vite.config.ts`: `server.host = true`, port 5173, proxy `/api` and `/health` to
  `http://127.0.0.1:8000` (single origin for the phone; no service ports published).
- Pages (state-based navigation in `src/App.tsx`):
  - Home: upload card (normal Android file picker, `accept=".apk"`, extension and
    size/type error messages, "Uploading..." progress state) and the scan list.
  - Scan detail: status badge (Queued / Scanning / Completed / Failed), live polling
    every 3 s while active, app metadata with "unknown" for missing versions,
    indicative risk level badge with severity counts and the triggering findings,
    findings list with severity filter.
  - Report view: print-friendly (`print:` classes, "Print / Save as PDF") with the
    limitations section.
- Components: `StatusBadge`, `RiskBadge`, `FindingsList` (cards below `md`,
  table from `md` up).
- Mobile-first: single column from 360 px, `sm:`/`md:` breakpoints for wider screens,
  cards instead of wide tables on phones, no fixed widths, `break-words`, tap targets
  `min-h-11` (44 px), base text size readable without zooming.

## Checks (raw)

```
ESLint          exit code: 0
Prettier        All matched files use Prettier code style!
TypeScript      exit code: 0
Vitest          Test Files  2 passed (2)
                Tests  5 passed (5)
Vite build      dist/index.html                   0.52 kB │ gzip:  0.32 kB
                dist/assets/index-CRFeT6VK.css  12.97 kB │ gzip:  3.19 kB
                dist/assets/index-BEyr1xKi.js  204.40 kB │ gzip: 63.48 kB
                ✓ built in 2.86s
```

Tests: `FindingsList` card view, `FindingsList` table view, severity filter callback,
`App` empty state, and `App` rejecting a non-APK file before any API call.

No Playwright or browsers were installed.

## Disk

```
Name UsedGB FreeGB
---- ------ ------
C    246.49   3.52
D     65.32  13.58
```

## Notes

- A test-only fix was needed: React Testing Library does not auto-clean the DOM
  without test globals, so `src/test/setup.ts` now calls `cleanup()` after each test.
- `userEvent.upload` respects the input's `accept` attribute by default; the
  non-APK test passes `applyAccept: false` so the app's own validation is exercised.
