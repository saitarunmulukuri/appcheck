# Results for the presentation (real data)

Generated from the PostgreSQL database and the stored raw reports on 2026-12-19.
Nothing here is estimated; values come from `scans`, `findings` and the report files.

## Per-APK results

| APK | App (version) | Status | Scan time | Report size | Critical | High | Medium | Low | Info |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| OVAA-1.0.0-app-debug.apk | Oversecured Vulnerable Android App (1.0 / 1) | Completed | 37.2 s | 718,030 B | 0 | 4 | 12 | 5 | 0 |
| InsecureBankv2-v3.apk | InsecureBankv2 (-) | Completed | 18.4 s | 792,308 B | 0 | 2 | 4 | 25 | 3 |
| Damn-Vulnerable-Bank-v1.1.0.apk | DamnVulnerableBank (1.0 / 1) | Completed | 0.8 s | 686,414 B | 0 | 3 | 8 | 5 | 0 |
| InsecureShop-v1.0.apk | InsecureShop (1.0 / 1) | Completed | 0.7 s | 453,005 B | 0 | 8 | 12 | 5 | 0 |

## APK provenance (official sources only, never executed)

| APK | Source | SHA-256 |
|---|---|---|
| InsecureBankv2 | GitHub release `dineshshetty/Android-InsecureBankv2` v3 | `771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e` |
| OVAA | GitHub release `oversecured/ovaa` 1.0.0 | `073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233` |
| Damn Vulnerable Bank | GitHub release `rewanthtammana/Damn-Vulnerable-Bank` v1.1.0 | `76c308fac6a655a3534771777780e004feb1d91be032857768c891b2baf40ba6` |
| InsecureShop | GitHub release `hax0rgb/InsecureShop` v1.0 | `a83298ae4a37fcab8101e8b41e513dd2199af71a94ea537d556a318e07d4d1bd` |

Scanner: MobSF v4.7.1 (pinned by digest).
Severity levels: PayShield's five levels after normalisation (see
`docs/mobsf-report-structure.md` for the mapping).

## Notes that must stay visible in the presentation

- InsecureBankv2 has no version in the table because the fresh MobSF report returned
  empty `version_name`/`version_code`; PayShield stores only values MobSF actually
  reports.
- The 0.7-0.8 s durations for Damn Vulnerable Bank and InsecureShop are real job times,
  but both APKs had already been scanned earlier in this session against the same
  MobSF instance. Their reports are complete (686 KB / 453 KB), yet those durations are
  not representative of a first scan. The 18-37 s figures for InsecureBankv2 and OVAA
  are first-scan times.
- Findings are automated indicators, not proof that an app is secure or insecure.
  MobSF cannot see runtime behaviour, and some checks were unavailable because the
  scanner has no internet access.
- Secrets and tracker findings are heuristics with Low/Medium confidence; they need
  manual verification.
