# Payment-application security rules (design catalogue)

Status: design only. Each rule is marked **supported** (MobSF provides the evidence),
**partial** (evidence exists but is weak), or **unsupported** (MobSF cannot prove it).

Evidence fields refer to the real MobSF v4.7.1 report keys documented in
`docs/mobsf-report-structure.md`. Rule ids are written as *rule mentions* because
MobSF's exact rule strings change between versions - the normaliser matches by field
and rule text, never by guessing an id.

## Severity, confidence and mapping

- Severity: PayShield's five levels (Critical, High, Medium, Low, Info).
- Confidence: High = concrete evidence (component, file, line); Medium = aggregated
  evidence; Low = heuristic (strings, trackers).
- MASVS-v2 categories are the OWASP MASVS 2.0 identifiers.

## Rules

| # | Rule | Evidence in MobSF report | Severity logic | Confidence | MASVS-v2 | What it cannot prove | False-positive risk | Support |
|---|---|---|---|---|---|---|---|---|
| 1 | Cleartext traffic allowed | `manifest_analysis.manifest_findings` entries about cleartext/`usesCleartextTraffic`, and `network_security.network_findings` cleartext entries | High when production manifest allows cleartext; Medium if only a network-security-config exception | High | MASVS-NETWORK-1 | Whether any sensitive traffic actually uses HTTP | Low - the manifest flag is explicit | Supported |
| 2 | Debuggable build | manifest finding `android:debuggable=true` (`appsec` also lists it) | High | High | MASVS-RESILIENCE-2 | Whether a debugger was ever attached | Very low | Supported |
| 3 | `allowBackup` enabled | manifest finding for `allowBackup` | Medium (High for banking apps that store tokens) | High | MASVS-STORAGE-1 | What data is actually backed up (Android version dependent) | Low | Supported |
| 4 | Exported components | `exported_count` (activities/services/receivers/providers), `exported_activities`, manifest findings per component | Medium per unprotected exported component; High if it processes intents with sensitive data | High | MASVS-PLATFORM-1 | Whether an attacker can exploit the component | Medium - many exported components are intentional | Supported |
| 5 | SMS permissions | `permissions["android.permission.SEND_SMS" / "READ_SMS" / "RECEIVE_SMS"]` with `status=dangerous` | High for financial apps | High | MASVS-PLATFORM-3 | Whether the app uses SMS for OTP interception | Low | Supported |
| 6 | Overlay permission abuse | permission `SYSTEM_ALERT_WINDOW` if present, plus code rules mentioning overlay | High | Medium | MASVS-PLATFORM-3 | Whether an overlay attack is actually possible | Medium | Partial |
| 7 | Hardcoded secrets | `secrets` list; `strings.strings_code` for context | Medium by default, Low when the match looks like a placeholder | Low | MASVS-STORAGE-1 | Whether the string is a real credential | High - mostly false positives | Partial |
| 8 | WebView issues | `code_analysis.findings` rules mentioning WebView (e.g. file access from URL, JS enabled, addJavascriptInterface) with file/line evidence | High when JS bridge + file access combine; Medium otherwise | High | MASVS-PLATFORM-2 | Whether a loaded URL is attacker-controlled | Low | Supported |
| 9 | Weak crypto indicators | `code_analysis.findings` rules for ECB, DES, SHA1/MD5, insecure random; certificate findings for SHA1 signatures | High for weak hash in signing, Medium for source-level weak algorithms | Medium | MASVS-CRYPTO-1 / CRYPTO-2 | Actual key strength or runtime usage of the algorithm | Medium - legitimate uses exist | Partial |
| 10 | Missing certificate pinning | none directly reliable; `android_ssl_pinning` rule text must be read carefully | Never automated. Always "manual review required" | - | MASVS-NETWORK-2 | Whether pinning exists at runtime or in the server | High | Unsupported |
| 11 | Trackers | `trackers.trackers` list, `detected_trackers` | Info | Medium | MASVS-PRIVACY (informational) | Whether the tracker sends financial data | Medium - SDK presence is not behaviour | Partial |
| 12 | Tamper-resistance indicators | absence of root/debug/emulator checks in `code_analysis`; certificate is debug; debuggable | Medium when debug-signed or debuggable; else "manual review required" | Medium | MASVS-RESILIENCE-1..4 | Whether the app is actually tamper-proof | Medium | Partial |

## Rules MobSF cannot support (never generate them)

- "PIN is stored securely" / "tokens are encrypted correctly" - needs runtime and
  server-side inspection.
- "Transactions cannot be tampered with" - needs dynamic analysis of the payment flow.
- "TLS is correctly enforced end to end" - MobSF sees the client only.
- "Root detection works" - presence of code is not proof of effectiveness.
- "Certificate pinning is implemented" - only manual review can confirm it.
- Any CVE claim: MobSF may list vulnerable libraries via SBOM, but PayShield must not
  assert a CVE unless it appears in the report with its identifier.

## Aggregation rules

- One finding per rule and per component/file; duplicates are merged by the normaliser's
  idempotent replace step.
- A High finding downgrades to Medium when the only evidence is a heuristic string.
- Permissions are information unless MobSF marks them dangerous.
- Every finding keeps `verification_status` (`automated` or `needs_manual_review`).
