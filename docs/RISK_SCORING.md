# Deterministic Risk Scoring & Privacy Separation

## Scoring Formula (`backend/app/services/risk_service.py`)

AppCheck calculates a transparent deterministic security score from **0 to 100** and maps it to a letter grade (**A** to **F**) based strictly on unique, deduplicated security findings:

1. **Deduplication:** Findings with identical non-empty `fingerprint` are counted once.
2. **Permission & Info Exclusion:** Any item with `category == "permission"` or `severity == "Info"` carries weight `0` and cannot reduce the score or raise the indicative risk level.
3. **Severity Weights & Confidence Multiplier:**

| Severity | Base Weight | Confidence Factor |
| --- | --- | --- |
| `Critical` | `10` | `High = 1.0`, `Medium = 0.75`, `Low = 0.4` |
| `High` | `7` | Same |
| `Medium` | `4` | Same |
| `Low` | `2` | Same |
| `Info` / `permission` | `0` | N/A |

$$\text{Penalty} = \sum_{f \in \text{unique non-permission findings}} \left( \text{Weight}(f.\text{severity}) \times \text{ConfidenceFactor}(f.\text{confidence}) \right)$$

$$\text{Score} = \text{round}\left(100 \times e^{-\text{Penalty} / 160}\right)$$

The exponential decay curve avoids hard-clamping real Play Store APKs to `0` while keeping clean apps near `100`. Quark Engine matches that only pass Level 3 (`<80%` confidence, meaning both APIs appear somewhere in the APK without a verified same-method call sequence) are recorded as `Info` (`0` penalty).

## Letter Grade & Indicative Risk Level

- **Grade thresholds:** `A` ($\ge 90$), `B` ($75\text{--}89$), `C` ($60\text{--}74$), `D` ($40\text{--}59$), `F` ($< 40$).
- **Indicative risk level:**
  - `High`: $\ge 1$ non-Low-confidence `Critical` finding or $\ge 3$ non-Low-confidence `High` findings
  - `Medium`: $\ge 1$ `Critical`/`High` finding or $\ge 5$ `Medium` findings
  - `Low`: otherwise

## Partial Scan Completeness Handling

- If all `3/3` engines complete -> `scan_completeness = "complete"`.
- If `1/3` or `2/3` engines complete -> `scan_completeness = "partial"` (score and grade are labeled as partial engine results in API responses and UI banners).
- If `0/3` engines complete -> `scan_completeness = "incomplete"` and `score = None`, `grade = None`.

## Privacy & Permission Analysis Rules

Permission observations (`scan_permissions` / `/api/v1/scans/{scan_id}/permissions`) strictly separate four concepts:
1. **Declared:** Present in `AndroidManifest.xml` (`declared = true`).
2. **Granted:** Always reported as `null` / `Unknown (static only)` because static APK inspection cannot query runtime device grants.
3. **API Usage Identified:** Whether DEX analysis observed references to mapped Android SDK APIs (`PERMISSION_API_MARKERS`).
4. **Runtime Access Observed:** Always `false` (`Not observed`) in static-only builds.

## Scoring Limitations

- A high numeric score (`90–100 / Grade A`) **does not prove an application is secure**; it means the executed static rules found few high-confidence issues.
- Static analysis cannot detect server-side flaws, obfuscated reflection/native-library behavior absent from symbol cross-references, or runtime intent/dataflows.
