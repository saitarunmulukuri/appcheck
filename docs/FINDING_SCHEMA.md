# Unified Finding Schema & Correlation Design

## Unified Finding Data Model

All engines (`mobsf`, `androguard`, `quark`) normalise raw scanner outputs into `NormalisedFinding` (`backend/app/scanners/base.py`) and persist them into the `findings` table (`backend/app/models/finding.py`).

| Field | Purpose |
| --- | --- |
| `id` (`finding_id`) / `scan_id` | Persistent finding primary key and owning scan UUID |
| `title` / `description` | Human-readable finding summary and analytical explanation |
| `category` | Canonical domain (`manifest`, `code`, `behaviour`, `certificate`, `secrets`, `trackers`, `permission`) |
| `severity` | Impact tier (`Critical`, `High`, `Medium`, `Low`, `Info`) |
| `confidence` | Evidence strength (`High`, `Medium`, `Low`) kept strictly orthogonal to severity |
| `source` / `contributing_engines` | Primary engine plus JSON list of all engines confirming the same underlying issue |
| `source_rule_id` | Engine-specific rule identifier (e.g., `00001.json`, `androguard.dex.weak_cipher`) |
| `affected_component` / `affected_class` / `affected_method` | Exact component, Dalvik class, or method where observed |
| `permission_name` | Related Android permission identifier if applicable |
| `evidence` / `file_path` | Preserved raw evidence snippets from all contributing engines |
| `references` | OWASP MASVS / CWE / rule labels (`references_json`) |
| `fingerprint` | Deterministic SHA-256 deduplication key |
| `recommendation` | Concrete defensive remediation guidance |
| `first_detected_at` | UTC timestamp when recorded |

## Deduplication Strategy (`backend/app/scanners/correlation.py`)

Cross-engine deduplication consolidates findings **only** when they agree on both canonical issue family and normalised target (`affected_component`, `permission_name`, `class->method`, or normalised `file_path`). Distinct findings from the same engine with different evidence (such as separate secret literals or separate exported components) are never collapsed together.

When multiple engines detect the same underlying issue:
1. All contributing engines are preserved in `contributing_engines`.
2. Individual evidence strings are retained (`[engine] ...`).
3. Severity is capped at the maximum reported severity across engines (never artificially inflated due to consensus).

## Evidence-Backed Finding Relationship Graph

```mermaid
flowchart TD
    F1["Finding A: High · Weak Cipher in MainActivity"]
    F2["Finding B: Medium · WebView JS in MainActivity"]
    F3["Finding C: High · Cleartext Traffic Allowed"]
    F1 -- "shared_code_location (Medium, Potential)" --> F2
    F3 -. "No shared class/component -> stays independent unless MASVS domain matches" .- F3
```

Edges in `finding_relationships` (`GET /api/v1/scans/{scan_id}/graph`) are created strictly from concrete shared attributes:
- `shared_code_location` (`High` if exact class + method match, `Medium` if shared class/Java path).
- `shared_component` (`High`, confirmed when two findings impact the same named component).
- `shared_masvs_domain` (`Low`, `is_inferred=true`, linking related controls under the same OWASP MASVS category, clearly labeled **Potential**).

Unrelated findings are returned as independent nodes with `has_relationships=false` rather than generating speculative edges.
