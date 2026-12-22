# PayShield Progress

## Phase 1 — Project architecture and environment setup

Status: complete and approved

- [x] Repository skeleton, FastAPI liveness endpoint, frontend scaffold
- [x] Ruff, format, Mypy, Pytest; ESLint, Prettier, TypeScript, Vitest, Vite build

## Phase 2 — Docker Compose and MobSF integration

Status: complete and approved

- [x] `docker-compose.yml` with backend, MobSF v4.7.1 and Redis 7.4.2 (both pinned by digest)
- [x] Private networks: `payshield-internal` (`Internal: true`), `payshield-edge`
- [x] Only `127.0.0.1:8000` published; MobSF and Redis have no host ports
- [x] Memory limits: backend 512 MiB, Redis 256 MiB, MobSF 3 GiB (verified live)
- [x] MobSF API key via `MOBSF_API_KEY`; unauthenticated API calls return 401
- [x] `.env` holds generated secrets and is Git-ignored; `.env.example` has placeholders
- [x] `docs/mobsf-api.md` records the verified API and the no-internet limitation

## Phase 3 — FastAPI backend and APK upload

Status: complete and accepted

- [x] `POST /api/v1/scans` (202) and `GET /api/v1/scans/{scan_id}`
- [x] `app/services/apk_validation.py`, `storage.py`, `scan_service.py`
- [x] `Scan` model, `ScanStatus` lifecycle values, Alembic migration
- [x] SQLite WAL mode and a 10 s busy timeout
- [x] Uploads in the named volume `payshield-backend-uploads` at `/data/uploads`;
      SQLite in `payshield-backend-data` at `/data/db`
- [x] Retry semantics: a Failed scan allows a retry that creates a new row/new scan_id;
      the failed row is kept for history

## Phase 4 — Background scan worker and MobSF API integration

Status: implemented; awaiting review

- [x] `app/services/mobsf_client.py`: upload, scan and report_json against MobSF
- [x] `app/workers/scan_worker.py`: RQ job, status transitions, raw report storage
- [x] `app/workers/queue.py` and enqueue-on-upload in the API (503 if the queue is down)
- [x] Compose `worker` service sharing the data, uploads and reports volumes
- [x] Mocked MobSF API tests plus worker success/failure tests
- [x] End-to-end: retry after Failed created a new scan, ran in the worker and Completed
      with a stored raw report
- [ ] Real-APK smoke test (needs practice APKs)

## Phase 5 — Database and scan history

Status: complete and committed

- [x] PostgreSQL 16 (internal network, no host port, 512 MiB limit, named volume);
      SQLite stays for unit tests; Alembic works on both (verified on a fresh Postgres DB)
- [x] Migration 0002: application_name, package_name, version_name, version_code
      extracted from real MobSF reports (null when absent)
- [x] GET /api/v1/scans with pagination, status filter and sort
- [x] DELETE /api/v1/scans/{id} removes row, APK, report and MobSF's copy (verified live)

## Phase 6 — Real findings extraction

Status: partly done

- [x] `docs/mobsf-report-structure.md` written from the real InsecureBankv2 and OVAA reports
- [ ] Finding model and migration 0003
- [ ] Normaliser modules in `app/scanners/`
- [ ] Worker "Processing findings" stage (idempotent)
- [ ] GET /api/v1/scans/{id}/findings and /report endpoints
- [ ] Tests with trimmed real-report fixtures

## P1 - Mobile Apps list with "Add from files"

Status: complete; tagged `demo-ready`

- [x] `AppsList` component with grouped apps and an "Add from files" Android-friendly
      file picker
- [x] "apps" tab in the UI
- [x] 4 component tests; frontend lint, format, typecheck, tests and build pass

## Item C - remove APKs, clean home, diff column, transaction import

Status: complete

- [x] Remove/Delete buttons for scans (Apps and Scans views)
- [x] Dashboard no longer auto-selects scans; stat cards removed from home
- [x] Diff column (New / Changed / Unchanged vs the previous scan of the same app)
- [x] Evidence tab: CSV import, custody log, transactions with filters
- [x] Backend models + migration 0004 for evidence, custody and transactions
- [x] 90 backend tests, 23 frontend tests, all checks green

NEXT: P3

## P2 - Payment rules and MASVS mapping

Status: complete

- [x] 12 payment rules with MASVS-v2 categories and support levels
- [x] `GET /api/v1/scans/{id}/assessment` (indicative), MASVS coverage
- [x] MASVS shown in the findings table and cards
- [x] Evidence delete endpoint (custody kept) + UI Remove; demo import removed
- [x] APK download link (`public/PayShield-debug.apk`)
- [x] Frontend deployed to Vercel (deployment protection disabled)
- [x] 96 backend tests, 23 frontend tests, all checks green

## B1 - Evidence log and transaction detail

Status: complete; awaiting review

- [x] Migration 0005 (transaction_id, verification_status, evidence_source)
- [x] `GET /api/v1/transactions/{id}` with evidence file and custody trail
- [x] Transaction detail page with Details navigation
- [x] 98 backend tests, 25 frontend tests (single-fork run)

NEXT: B2

## B2 - Correlation engine

Status: complete; live proof confirmed

- [x] Migration 0006 (`transaction_links`), exact-reference High and
      amount-window possible Medium matches, cross-source only, idempotent
- [x] `POST /evidence/{id}/correlate`, `GET /transactions/{id}/matches`
- [x] 104 backend tests; live proof appended to `docs/phase-reports/B2.md`

## B3 - Fraud indicator rules

Status: complete (backend verified); frontend test/build blocked by host memory

- [x] Migration 0007: `rule_settings` (with stored recommendation per rule),
      `fraud_flags`
- [x] Six documented, togglable rules; flags rebuilt idempotently per import
- [x] `GET /evidence/{id}/flags`, `GET /rules`, `PATCH /rules/{id}`
- [x] UI shows flags with confidence, evidence and recommendation
- [x] Wording grep: no "confirmed fraud" claims in code or UI
- [x] 113 backend tests
- [ ] Frontend Vitest/build re-run once host memory frees (see BLOCKERS.md)

NEXT: B5

## B4 - Forensic evidence report

Status: complete; awaiting review

- [x] Report data from real stored data (hash, custody, totals, indicators, flags)
- [x] `GET /evidence/{id}/report.json` and print-friendly `/report` (409 unless Completed)
- [x] No Playwright/Chromium - browser Print to PDF
- [x] 131 backend tests; verified live (HTTP 200, 4271-byte HTML)

## Render audit (2026-12-20, unattended)

Status: complete, read-only

- [x] MobSF cannot run on Render free (512 MB RAM): not deployed
- [x] Paid-tier feasibility and cost written up in `docs/render-mobsf-findings.md`
- [x] SYNC_FALLBACK confirmed working (inline Completed import on the public URL)
- [x] Auth re-verified publicly: 401 without key, 200 with key
- [x] Evidence import end-to-end on the public URL: PASS (import, transactions,
      flags, delete 204)

## Render deployment prep (2026-12-20)

Status: config ready; not deployed (user deploys)

- [x] `render.yaml` blueprint (API, worker, free Postgres and Key Value; MobSF not deployed)
- [x] `CORS_ORIGINS` setting (backend reads it instead of a hardcoded origin)
- [x] Plain `postgresql://` URLs automatically use the psycopg driver
- [x] `docs/render-deploy.md` with the exact env vars and free-tier limitations

## UI overhaul (2026-12-20)

Status: complete; all checks and live browser tests green

- [x] Shared design system (CSS component classes, light theme, navy desktop sidebar,
      mobile top bar + slide-over drawer, 8px radii, 1px borders, minimal shadows)
- [x] Hash router (`lib/router.ts`) with deep-linkable pages: overview, upload, scans,
      scan detail, APK report, apps, evidence, evidence detail, forensic report,
      transaction detail, rules, settings, not-found
- [x] Structured APK report page (8 sections: app info, methodology, executive summary,
      grouped findings, area observations, payment-rule table + MASVS coverage,
      limitations, final observations) with print toolbar
- [x] API-key gate, connection and system-status handling; scoped notices; 409 duplicate
      handling; friendly 503 queue-unavailable upload error
- [x] New `GET /api/v1/overview`; `severity_counts` on scans; PATCH rules and correlate
      now refresh indicators (backend tests added)
- [x] Mobile forensic report table made scrollable; page-level empty states use an h1
- [x] Backend: 137 passed, 1 skipped; ruff check/format clean on all files except three
      pre-existing UP042 hints (str+Enum -> StrEnum, left unchanged on purpose)
- [x] Frontend: typecheck OK, lint 0 errors (1 react-refresh warning), 9 files / 28 tests
      passed, production build OK
- [x] Live Playwright checks (desktop 1440x900 + mobile 390x844): all routes render with
      no horizontal overflow and no console/page errors; 7 end-to-end blocks passed
      (import, correlate, flags, filters, transaction, reports, print, JSON download,
      rules toggle, scan tabs, upload errors, settings, auth gate, mobile drawer)

## Production hardening (2026-12-20)

Status: complete; all checks green

- [x] Error boundary with a reload fallback so a render error never blanks the app
- [x] Skip link, `main` landmark focus after navigation, and per-route document titles
- [x] Mobile drawer: focus moves inside on open, Tab is trapped, Escape/close returns
      focus to the menu button, `aria-expanded` on the trigger
- [x] Scan-result tabs support ArrowLeft/ArrowRight/Home/End with roving tabindex
- [x] `prefers-reduced-motion` respected; page-level empty states use an h1
- [x] Backend: API responses send `X-Content-Type-Options: nosniff`,
      `Referrer-Policy: no-referrer` and `Cache-Control: no-store`; unhandled errors
      return a generic JSON 500 (details stay in server logs)
- [x] README and docs/DEMO.md updated to describe the current app
- [x] Tests: 140 backend passed (1 skipped); 14 frontend files / 39 tests;
      Playwright e2e 7/7 blocks (desktop + mobile, drawer focus trap included);
      route audit ALL ROUTES OK with no overflow or console errors

## Navigation & UX upgrade (2026-12-20)

Status: complete; all checks green

- [x] Command palette (Ctrl/Cmd+K, or the sidebar and mobile search buttons): jumps to
      any page, recent scan or statement import; grouped results, arrow/Enter/Escape
      keys, focus restore and a scroll lock
- [x] Copy buttons for scan IDs, SHA-256 hashes, transaction IDs and UPI references
- [x] Deep-linkable state: scan-result tabs (`?tab=assessment|details`) and scan-history
      filters (`?status=&sort=&page=`) survive reloads and can be shared
- [x] Scan-history pagination now has an out-of-range state with a "Back to page 1" action
- [x] Tests: 17 frontend files / 47 tests; Playwright e2e 8/8 blocks; route audit
      ALL ROUTES OK

## Monochrome terminal UI (2026-12-20)

Status: complete; all checks green

- [x] Monochrome black/white design system with thin outlined borders, square
      geometry, corner ticks and mono headings paired with a sans body font
- [x] Light and dark themes driven by CSS variables, toggled from the sidebar or the
      mobile header and persisted in localStorage (applied before first paint)
- [x] Terminal touches: blinking title cursor, typed `$` command line on the overview,
      `>` prompt in the command palette, no keycap visuals or glow effects
- [x] Every severity, status, risk, notice and flag colour reduced to monochrome
      intensity levels while keeping the wording unchanged
- [x] API key flow fixed at the root cause: `.env` contents are parsed (BOM, CRLF,
      `export`, quotes, escapes, comments, multi-line values), the key is validated
      against `/api/v1/config` before it is stored, stale stored values are normalised,
      and the UI updates immediately with meaningful errors
- [x] Tests: 19 frontend files / 64 tests (env parser, theme, API key card, ...)
- [x] Browser audit: every route in light and dark themes on desktop (1440x900),
      tablet (820x1180) and mobile (390x844) - no overflow, no console errors

## Motion, diagnostics and APK checks (2026-12-20)

Status: complete for what this host can verify; two items blocked by missing infrastructure

- [x] Purposeful animations: page fade-in, palette/drawer entrance, notice fade,
      copy confirmation, indeterminate scan-progress bar, button press feedback and a
      smooth theme switch; all disabled automatically under reduced motion
- [x] Scan failures now expose the stored technical reason through the API and show it
      on the failed scan page; "scanner unavailable" and "queue unavailable" upload
      errors are no longer conflated
- [x] APK parsing verified against a real 7.2 MB APK (490 entries, 8.6 MB
      uncompressed) and a tiny APK through the real validation service
- [x] The Download APK link serves the real 7.2 MB installable APK (Android WebView
      wrapper that loads the deployed web app), not an HTML page
- [x] Backend 141 passed, 1 skipped; frontend 19 files / 64 tests; e2e 9/9 blocks;
      route audit ALL ROUTES OK in both themes on desktop, tablet and mobile
- [x] MobSF v4.7.1 installed natively on this Windows host (Python 3.12 + its own
      home under `.cache/mobsf`), served on `127.0.0.1:8008`; Redis is absent, so the
      API now falls back to running the real scan in-process when `SYNC_FALLBACK=true`
- [x] Live scans verified through the API with real APKs of different sizes:
      PayShield-debug.apk (7.2 MB) Completed in ~50 s with 6 findings (3 High, 3 Medium)
      and the correct app/package metadata; tiny-test.apk (165 B) Completed in ~13 s;
      re-uploading a scanned APK returns 409 with the existing scan id
- [x] `scripts/start-local.ps1` starts MobSF, the API and the dev server when they are
      not already running (keys are read from .env and never printed)
- [ ] BLOCKED - rebuilding the Android APK: no Android SDK, JDK 17 or adb on this host
      (`android/local.properties` points at a missing `C:\Users\admin\...\Sdk`), so the
      APK cannot be recompiled or installed/verified here; the existing APK is unchanged

## Installable Android app & mobile hardening (2026-12-20)

Status: web/installed-mode work complete and verified; APK rebuild still blocked

- [x] Installed-app detection via the Capacitor bridge (`isInstalledApp`); inside
      the installed app every Install/Download APK entry point (sidebar, mobile
      header, Settings card) is hidden and the card says "Installed Android app"
- [x] Safe-area handling for notches and gesture bars: `viewport-fit=cover` plus
      `env(safe-area-inset-*)` on the mobile header, footer and drawer
- [x] Eight-viewport responsive audit (360x640, 390x844, 430x932, 820x1180,
      1180x820, 844x390, 1280x800, 1440x900) in both themes on every route; fixed
      two real horizontal-overflow bugs (long finding titles inside flex items and
      report area cards inside a grid)
- [x] Performance: the two report pages are lazy-loaded as separate chunks
- [x] Tests: 20 frontend files / 69 tests; Playwright e2e 10/10 blocks including an
      installed-mode simulation; route audit 176 checks all OK
- [ ] BLOCKED - building/installing the APK: this host has no Android SDK, JDK 17 or
      adb, so no new APK can be compiled and installation cannot be tested here; the
      shipped APK is an Android WebView shell that loads the deployed web app, so it
      stays in sync with the deployment without reinstalling

## Practice APKs

Target directory: `D:\authorised-apks`

- [x] `InsecureBankv2-v3.apk`, `OVAA-1.0.0-app-debug.apk`
- [x] DIVA alternatives from official releases: `Damn-Vulnerable-Bank-v1.1.0.apk`,
      `InsecureShop-v1.0.apk` (both scanned, never executed)
- [ ] DIVA itself: no prebuilt APK in the official repo (README points to payatu.com
      or a source build)

## Pending after Phase 6

- Phase 7 payment rules (design doc not started), the "Phase 4.5" upload/status page,
  and the remaining normaliser work above.


## Local web demo (2026-12-21)

- [x] Created a Python 3.12 backend environment in .cache/venv312 because the copied environment pointed to a missing Python install.
- [x] Started the web app, API and MobSF v4.7.1 on loopback. Confirmed that SQLite and the authenticated MobSF API respond.
- [x] Verified Overview, Analyse APK and Evidence in Chromium. Backend tests passed (142 passed, PostgreSQL test skipped). Frontend tests passed (69 passed) and TypeScript checks passed.
- [ ] Full-stack readiness requires Redis. This local run uses the in-process fallback. A fresh live APK scan and PostgreSQL integration were outside this run.


## Native Android APK demo

- [x] Built a separate native Android app with Java, Gradle and the SDK command-line tools. The signed debug demo installs on Android 11 and later. No Android Studio or WebView required.
- [x] Added separate installed-app and APK-file pickers. The upload code checks the exact approved InsecureBankv2 and OVAA APK hashes. The existing API validates APK structure and stores results from MobSF v4.7.1.
- [x] Gradle assembleDebug and lintDebug passed with zero lint errors and seven warnings. APK signing verified. Host checks accepted both approved samples from both source modes and rejected three unsupported inputs.
- [x] Emulator showed launcher apps and opened the Android APK file picker. A fresh InsecureBankv2 upload completed through the native app and displayed 54 real indicators with confidence and available fixes. Installed-app upload verification on a physical phone is pending.
- [ ] Next phase, after approval. Add native transaction evidence import and reports using synthetic statements. Scoped HTTPS API access for remote testers and a verified DIVA test build are pending. The demo currently connects to the local backend through USB or the emulator.

## Native APK distribution

- [x] Published the signed PayShield Native 0.1.0 demo at https://payshield-native-download.vercel.app/ in the separate Vercel project payshield-native-download.
- [x] Verified the production page and APK returned HTTP 200 without a login. The download headers identify an Android APK, and the downloaded SHA-256 matches the signed local build.
- [ ] Remote scanning still requires a configured PayShield API and authorised tester access.

## Android original interface update (0.2.0)

- [x] Bundled the original PayShield React interface in the Android APK, preserving the existing screens and styling. The Android pickers are on Upload APK. The app uses the real backend for scans and findings.
- [x] Kept API keys masked in the Android UI and out of the bundle. Settings offers the hosted API and a USB connection for local scans.
- [x] Gradle build and Android lint passed with zero lint errors. All 69 frontend tests passed. The update uses the same signing certificate as 0.1.0.
- [x] On the emulator, verified the original dark Overview, masked key entry, USB API authentication and both input pickers. The Android APK file flow completed a real OVAA scan and opened the original findings screen with 9 indicators.
- [x] Published 0.2.0 at https://payshield-native-download.vercel.app/. An unauthenticated download returned HTTP 200 and matched the verified local APK byte-for-byte.
- [ ] Hosted API liveness is up, but its MobSF readiness check reports unavailable. A private hosted scanner, per-user authentication, key rotation and release signing remain for production.

## Android 0.3.0 release source

- [x] Version 0.3.0 and the ADB pull-path fix are recorded in the existing release commits.
- [x] The reported phone checks confirmed that InsecureBankv2 and OVAA matched their existing completed scans by SHA-256. DIVA installation remains pending.
- [x] Added the Vercel download page, configuration and matching signed APK under download-site/ so the published release can be reproduced from Git.

## Installed-app scanning and loading (0.4.0)

- [x] Added a separate Installed Apps screen with native Android package metadata and lazy-loaded icons, search, single and batch selection, upload progress, and links to the existing scan results. Only authorised DIVA, InsecureBankv2 and OVAA standalone installations are eligible in this workspace.
- [x] Preserved the browser APK upload and Android document picker. The APK requests Internet access. Installed-app visibility uses manifest queries, and file picking uses Android's Storage Access Framework.
- [x] Reduced initial Android JavaScript from about 356 kB to 256 kB by loading pages on demand. Installed-app inventory can render while the API connects. Findings render before the assessment or previous-scan comparison, and the MobSF readiness request asks for a single scan entry.
- [x] Verified a real web upload against the local API. InsecureBankv2 matched an existing complete scan and opened the report. Android build, signing verification against 0.3.0, and lint passed. The live MobSF one-record probe passed.
- [ ] Complete installed-app and file-picker scans on Android devices across supported OS versions. The Android 16 emulator reported successful installs, then host memory pressure prevented running the end-to-end phone flows. Hosted MobSF remains unavailable.
- [x] TypeScript checks and 73 frontend tests passed, including batch submission and disconnected inventory. Backend tests passed (142 passed, one PostgreSQL integration test skipped).
