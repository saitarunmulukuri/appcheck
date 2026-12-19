# MobSF report structure (v4.7.1)

Based on the real JSON reports stored by PayShield for:

| App | APK SHA-256 | MobSF version |
|---|---|---|
| InsecureBankv2 | `771cdae4693b7f33df702074bf9a0dfb6e38bebdbeb74cfd202314d73a516d9e` | 4.7.1 |
| OVAA | `073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233` | 4.7.1 |

Full reports stay out of Git; only trimmed excerpts are committed as test fixtures.

## Top-level identity fields (observed)

`app_name`, `package_name`, `version_name`, `version_code`, `md5`, `sha1`, `sha256`,
`file_name`, `size`, `app_type`, `min_sdk`, `max_sdk`, `target_sdk`, `timestamp`,
`title`, `version`, `icon_path`, `main_activity`, `base_url`, `host_os`, `dwd_dir`,
`average_cvss` (null in both samples), `virus_total` (null in both samples).

## Sections actually seen

- `manifest_analysis`: `{manifest_findings: [...], manifest_summary: {...}}`.
  Each finding: `rule`, `title`, `severity`, `description`, `name`, `component`.
  InsecureBankv2 has 13 manifest findings; the first is
  `{"rule": "vulnerable_os_version", "title": "App can be installed on a vulnerable unpatched Android version 4.0.3-4.0.4, [minSdk=15]", "severity": "high", ...}`.
- `code_analysis`: `{findings: {<rule key>: {files: {<path>: "line,line"}, metadata: {cvss, cwe, owasp-mobile, masvs, ref, ...}}}, summary: {...}}`.
  InsecureBankv2 has 0 code findings; OVAA has 6, for example
  `android_webview_allow_file_from_url` with
  `files: {"oversecured/ovaa/activities/WebViewActivity.java": "25,24"}` and
  `metadata: {"cvss": 6.1, "cwe": "CWE-200: Information Exposure", "owasp-mobile": "M1: Improper Platform Usage", "masvs": "MSTG-PLATFORM-7", ...}`.
- `permissions`: `{<permission>: {status, info, description}}`, where `status` is
  `normal` or `dangerous`. Example: `android.permission.SEND_SMS` is `dangerous`.
- `network_security`: `{network_findings: [], network_summary: {}}` (empty in both samples).
- `secrets`: a list of strings, e.g. InsecureBankv2
  `"\"loginscreen_password\" : \"Password:\""`, OVAA `"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"`.
- `trackers`: `{detected_trackers, total_trackers, trackers}` (InsecureBankv2: 3 detected, OVAA: 0).
- `certificate_analysis`: `{certificate_info, certificate_findings, certificate_summary}`.
- `appsec`: aggregated lists `high`, `warning`, `info`, `secure`, `hotspot` (items like
  `{title, description, section}`), plus `security_score`, `trackers`, `total_trackers`
  and app identity fields.
- `malware_permissions`: `{top_malware_permissions, other_abused_permissions, total_malware_permissions, total_other_permissions}`.
- `exported_count`: `{exported_activities, exported_services, exported_receivers, exported_providers}`.
- `activities`, `providers`, `receivers`, `services`, `browsable_activities`, `exported_activities`.
- `sbom`: `{sbom_versioned, sbom_packages}`.
- `strings`: `{strings_apk_res, strings_so, strings_code}`.
- `logs`: list of `{timestamp, status, exception}` (MobSF internal log records).
- `playstore_details`: `{error, description}`.
- `files`: list of files inside the APK (556 for InsecureBankv2, 423 for OVAA).
- `apkid`, `behaviour`, `binary_analysis`, `domains`, `urls`, `emails`, `firebase_urls`,
  `js_analysis`, `libraries`, `niap_analysis`, `permission_mapping`.

## Proposed MobSF -> PayShield severity mapping

| MobSF value | PayShield level |
|---|---|
| `high` | High |
| `warning` | Medium |
| `info` | Low |
| `hotspot` | Medium (needs manual review) |
| `secure` | Info (not a finding) |

Confidence: High when MobSF provides a rule id and concrete evidence (file/line or
component); Medium for aggregated `appsec` entries without a rule id; Low for
heuristic/string matches (e.g., `secrets`).

## Limitations

- MobSF cannot prove absence of a vulnerability; PayShield findings are indicators.
- Without internet access, tracker/domain intelligence and VirusTotal may be missing.
- `secrets` entries are raw strings; they can be false positives.
- Certificate pinning absence is not reported by MobSF; it requires manual review.
