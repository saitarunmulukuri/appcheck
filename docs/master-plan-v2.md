# Master Plan v2 - Module B merge (Transaction Forensics)

Date: 2026-12-20. Expo: 2027-01-02. Status: **plan only, awaiting approval**.
Source of truth: `../PROJECT_SPEC.md` sections 16-17.

## Platform decision

- The deliverable stays the **web app** (React frontend, FastAPI backend).
- **Notification-based auto-capture cannot work from a web app.** Reading other
  apps' notifications needs Android's `NotificationListenerService`, which only a
  native Android app can host. It is planned only as a **post-expo stretch goal**
  (appendix), not built this week.
- If sir specifically wants notification capture before January 2, say so now and
  this plan is restructured around a native build instead.

## Baseline already built (Module B)

- CSV statement import with SHA-256, content-addressed storage and a chain-of-custody
  log (`evidence_imports`, `custody_events`).
- Normalised `transactions` table with a filterable Transactions screen.
- Delete with a preserved custody archive.

The phases below cover only the gap to the merged scope.

Explicit scope statement: **PDF statement parsing is deferred** - it is not part of
B1-B6 this week. Only CSV statements are parsed; PDF uploads stay rejected with 415
until a later phase. The screenshot stub (B5) is the first item cut if time runs short.

## Phases this week

| Phase | Goal | Effort |
|---|---|---|
| B1 | Evidence-log and transaction-detail screens | 0.75 d |
| B2 | Correlation engine | 1 d |
| B3 | Fraud indicator rules with toggles | 1 d |
| B4 | Forensic report (JSON + print view) | 0.75 d |
| B5 | Screenshot intake stub (first item cut if time runs short) | 0.25 d |
| B6 | Tests, docs, demo rehearsal | 0.75 d |
| **Total** | | **~4.5 d** (Dec 20-27, with buffer) |

### B1 - Evidence log and transaction detail

- Files: `frontend/src/pages/TransactionDetailPage.tsx`, evidence-log section in
  `EvidencePage.tsx`, backend `GET /api/v1/transactions/{id}`.
- DB: `transactions` gains `transaction_id`, `verification_status`
  (unverified/verified/conflict), `evidence_source` (csv/pdf/screenshot).
- APIs: `GET /api/v1/transactions/{id}` (row, source file hash, custody, links,
  flags).
- Tests: detail returns the hash and flags; unknown id -> 404.
- Acceptance: every transaction links back to its file hash and custody entries.
- Risks: none significant.

### B2 - Correlation engine

- Files: `backend/app/services/correlation_service.py`,
  `backend/app/models/correlation.py`, migration.
- DB: `transaction_links` (id, left_id, right_id, match_type, confidence,
  created_at; unique pair).
- Logic: exact match on reference id (confidence High, "exact match"); otherwise
  same amount (and currency) within a time window (default 24 h) -> "possible match",
  confidence Medium; never merges rows, only links them.
- APIs: correlation runs after parsing (`POST /api/v1/evidence/{id}/correlate` also
  exposed), `GET /api/v1/transactions/{id}/matches`.
- Tests: exact reference match; amount+window match; different amount or outside
  window -> no link; idempotent re-run; cross-source only.
- Acceptance: every link states its type and confidence; "possible match" wording.
- Risks: timezone differences between sources; mitigate by comparing UTC timestamps.

### B3 - Fraud indicator rules

- Files: `backend/app/services/fraud_rules.py`, `backend/app/models/fraud_flag.py`,
  rule settings, migration.
- DB: `fraud_flags` (id, rule_id, transaction_id, evidence JSON, confidence,
  status open/dismissed, created_at), `rule_settings` (rule_id, enabled).
- Rules (documented, each togglable, rule-based - not AI): duplicate reference;
  amount mismatch between linked sources; missing bank confirmation for a claimed
  payment; repeated failed transactions; unusual frequency (configurable window);
  conflicting status.
- APIs: `GET /api/v1/evidence/{id}/flags`, `PATCH /api/v1/rules/{rule_id}`,
  `GET /api/v1/rules`.
- Tests: one true and one false-positive case per rule; a disabled rule produces no
  flag; every flag carries evidence.
- Acceptance: each flag says "indicator for review", never "confirmed fraud".
- Risks: heuristic noise; keep thresholds documented and configurable.

### B4 - Forensic report

- Files: `backend/app/reports/forensic_report.py`, HTML template,
  `GET /api/v1/evidence/{id}/report.json`, `GET /api/v1/evidence/{id}/report`
  (print-friendly HTML view only - the browser's Print to PDF is used; **no
  Playwright or Chromium** for this report).
- Content: evidence ID, source, hash, timestamps, matched records, flags with
  evidence, confidence, and the line "not independently verified as
  court-admissible evidence."
- Tests: report requires a completed import; contains the evidence hash and the
  disclaimer; flags appear with evidence.
- Acceptance: the JSON and the print view show the same data.

### B5 - Screenshot intake stub

First item cut if the schedule gets tight (B3 and B4 always come first).

- Files: `evidence_validation.py` accepts `image/png`/`image/jpeg` and stores it with
  a hash and custody entry, status "OCR pending"; parser not implemented.
- Tests: screenshot accepted and hashed; no transactions created.
- Acceptance: the UI says clearly that OCR is not implemented yet.

### B6 - Tests, docs, demo

- Full check runs after every phase (pytest, ruff, format, mypy, frontend checks).
- `docs/DEMO.md` updated; report per phase in `docs/phase-reports/`.

## APIs added by Module B this week

```
GET    /api/v1/transactions/{id}
GET    /api/v1/transactions/{id}/matches
POST   /api/v1/evidence/{id}/correlate
GET    /api/v1/evidence/{id}/flags
GET    /api/v1/rules
PATCH  /api/v1/rules/{rule_id}
GET    /api/v1/evidence/{id}/report.json
GET    /api/v1/evidence/{id}/report
POST   /api/v1/evidence            (extended: screenshot stub)
```

## Acceptance criteria (merged scope)

- Every uploaded file has a SHA-256, an unmodified stored original and a custody
  entry (who/when/what action).
- Transactions carry the normalised fields, with `verification_status` starting at
  "unverified".
- Correlation never claims certainty for amount-window matches.
- Every fraud flag shows evidence, confidence and "indicator for review".
- The report includes hashes, matches, flags and the court-admissibility disclaimer.
- Parsers are tested only with synthetic fixtures; real files stay in the
  gitignored `data/` folder.
- UPI PIN and full account numbers are never stored; account numbers only as last 4
  digits.
- No attempt to read another app's private storage or to reach payment backends.

## Effort and deadline

~4.5 working days, leaving roughly a week for the APK-scanner phases, the UPI PPT,
and expo preparation. High-risk items: PDF statement parsing and Playwright PDF.

## Appendix: android-notification-module (future, post-expo stretch)

A separate native Android companion app, **not built now**:

- Kotlin, `NotificationListenerService` enabled by the user in Android settings.
- Filters notification packages to payment apps the user selects.
- Parses amount, direction, counterparty and reference heuristically.
- Stores rows in Room locally and forwards them over HTTPS to this same backend
  (`POST /api/v1/notifications`, authenticated per user).
- Only payment-notification content is processed; nothing is read from the other
  apps' storage.
- Distribution and Play Store policy review are out of scope for the expo.
