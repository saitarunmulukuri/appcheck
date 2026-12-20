# Item 2 report - mobile pass on the Evidence screens

## Honest limitation

This environment's browser tools have no viewport control (no way to force 360/414 px),
and Playwright/browsers were not to be installed, so the pass is a **static markup
audit** of the four screens against the mobile checklist, not a visual screenshot check.
The dev server at `http://localhost:5173` can still be checked by eye in Chrome's device
toolbar.

## Screens reviewed

- Transactions (Evidence tab: filters + list + parsing hint)
- Transaction Detail (`TransactionDetailPage`)
- Evidence Log (chain-of-custody list + import list)
- Flags (fraud indicators with evidence and recommendation)

Checklist: horizontal scroll, cut-off text, tap-target size, tables collapsing.

## What was already fine

- Filter inputs, file picker, "Open transactions", "Remove", "Details", back buttons:
  all `min-h-11` (44 px).
- Filters stack in one column on phones (`grid gap-3 sm:grid-cols-3`).
- Long hashes use `break-all font-mono`, custody details in the detail page use
  `break-words`, flag evidence and recommendations use `break-words`.
- No `<table>` is used on these screens (lists only), so nothing needs to collapse.

## Fixed

1. Transactions section heading with the file name: added `break-words`.
2. Transaction card row (counterparty + amount): counterparty is now
   `min-w-0 break-words` and the amount `shrink-0`, so a long payee cannot push the
   amount off screen.
3. Evidence-log custody entries: added `break-words` (the `sha256=... file=...`
   detail strings previously could overflow).

## Raw checks

```
Frontend
ESLint                 exit: 0
Prettier               All matched files use Prettier code style!
TypeScript             exit: 0
Vitest                 8 files, 26 tests passed
Vite build             ✓ built in 3.15s

Backend
pytest                 125 passed, 1 skipped
ruff check .           All checks passed!
ruff format --check .  89 files already formatted
mypy app               Success: no issues found in 61 source files
```

## Disk

```
C 3.02 GB free   D 12.72 GB free
```
