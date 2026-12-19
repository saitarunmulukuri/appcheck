# Module B - Transaction Evidence Analyser: plan (design only)

Status: **plan only**. Nothing in this document is built yet.

## Purpose

Import financial transaction statements (CSV first, PDF later), preserve their
integrity, and produce an auditable analysis: a timeline, totals per counterparty and
period, duplicate/repeated-payment indicators, and a police-style PDF report that
states its methodology and limitations.

## Architecture (reusing existing services)

```
upload (multipart) --> evidence_validation (extension, size, structure)
                    --> storage (content-addressed file, SHA-256)
                    --> EvidenceImport row + CustodyEvent
                    --> RQ job --> statement parser (CSV now, PDF later)
                                 --> Transaction rows
                                 --> analysis (timeline, totals, duplicates)
                                 --> report renderer (Playwright PDF, Phase 11 reuse)
```

Reuses from Module A:
- `app/services/storage.py` style content-addressed storage (new directory, same pattern)
- `app/database/session.py` (PostgreSQL, SQLite for tests)
- RQ queue/worker pattern (`app/workers/`)
- settings, validation-error pattern, pagination pattern
- the PDF rendering approach planned for Phase 11 (Playwright + HTML template)

## Database changes (new tables, migrations 0004+)

- `evidence_imports`: id (UUID), sha256, original_filename, content_type
  (`csv`/`pdf`), size_bytes, status (Queued/Parsing/Analysing/Completed/Failed),
  error, created_at, updated_at.
- `custody_events`: id, evidence_id (FK), action (`imported`, `parsed`, `analysed`,
  `report_generated`, `exported`), actor, detail, created_at. Append-only.
- `transactions`: id, evidence_id (FK), occurred_at, amount, direction
  (debit/credit), counterparty, reference, raw_row (JSON), row_number.
- `analysis_runs`: id, evidence_id (FK), period_start, period_end, totals_json,
  indicators_json, created_at.

## APIs

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/v1/evidence` | POST | Import a statement (202) |
| `/api/v1/evidence` | GET | List imports (paginated) |
| `/api/v1/evidence/{id}` | GET | Status and metadata |
| `/api/v1/evidence/{id}/custody` | GET | Chain-of-custody log |
| `/api/v1/evidence/{id}/timeline` | GET | Chronological transactions |
| `/api/v1/evidence/{id}/summary` | GET | Totals per counterparty/period |
| `/api/v1/evidence/{id}/indicators` | GET | Duplicate/repeated-payment indicators |
| `/api/v1/evidence/{id}/report` | GET | Generated PDF |

## Phases

1. CSV import: validation, hashing, custody log, transaction parsing.
2. Analysis: timeline, totals per counterparty and period.
3. Indicators: duplicate payments (same amount/counterparty/reference within a
   window) and repeated payments (same amount+counterparty on multiple dates).
   Each indicator carries a confidence level and its evidence rows.
4. PDF report (police style): methodology, evidence hashes, timeline, totals,
   indicators, limitations, custody appendix.
5. PDF statement import (parser per bank format, clearly versioned).

## Tests (synthetic records only)

- Valid CSV import stores SHA-256 and a custody event.
- Wrong extension / malformed CSV / oversized file are rejected.
- Amount and date parsing edge cases (currency symbols, DD/MM vs MM/DD documented).
- Duplicate detection true/false positives on synthetic rows.
- Period and counterparty totals equal hand-computed sums.
- Custody log is append-only and ordered.
- PDF report renders with the evidence hash on every page footer.
- Idempotent analysis: re-running does not duplicate transactions or indicators.

## Acceptance criteria

- Every imported file has a SHA-256 and a custody entry; deleting evidence removes
  its transactions but never its custody history (soft-delete or archive).
- Indicator output never claims fraud - it says "indicator, confidence X, evidence rows".
- The report lists its limitations and cannot be generated without a completed run.
- No real banking data in the repository or tests.
