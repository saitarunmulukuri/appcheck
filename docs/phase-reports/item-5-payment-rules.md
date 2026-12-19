# Item 5 report - payment rules catalogue

`docs/payment-rules.md` written (design only, no code).

Contents: 12 rules covering cleartext traffic, debuggable builds, allowBackup,
exported components, SMS permissions, overlay abuse, hardcoded secrets, WebView issues,
weak crypto, missing pinning, trackers and tamper-resistance indicators. Each rule lists
its MobSF evidence field, severity logic, confidence, MASVS-v2 category, what it cannot
prove, false-positive risk and support level. Six claims MobSF cannot support are listed
as never to be generated, and certificate pinning is manual-review only.

Grounding: evidence fields come from the real reports studied for
`docs/mobsf-report-structure.md` (`manifest_analysis.manifest_findings`,
`code_analysis.findings`, `permissions`, `certificate_analysis`, `secrets`, `trackers`,
`network_security`, `exported_count`, `strings`).

## Quality gate (raw)

```
pytest                 66 passed, 1 skipped, 1 warning
ruff check .           All checks passed!
ruff format --check .  52 files already formatted
mypy app               Success: no issues found in 38 source files
```
