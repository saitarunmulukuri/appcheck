# Test fixtures

`mobsf_ovaa_excerpt.json` is a **trimmed excerpt of a real MobSF v4.7.1 report**,
not synthetic data.

- Source APK: OVAA 1.0.0 (`app-debug.apk`), Oversecured Vulnerable Android App
- APK SHA-256: `073d87a2bcbfcd539146854681d4968960dbee0209673b17cdbe1aaed6705233`
- APK MD5: `fa38cb80b14a0bb93084de8ee442afdd`
- Produced by: MobSF v4.7.1 (`opensecurity/mobile-security-framework-mobsf`,
  digest `sha256:1b45341273da0e3e520a979903b5c75a5814d165e31e3093fe20540ae70dec96`)
- Trimmed by: keeping selected top-level keys and the first few entries of each
  list, without changing any value.

The full report stays out of Git (it is stored in the `payshield-backend-reports`
Docker volume).
