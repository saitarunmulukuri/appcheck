# Blockers

## 2026-12-20 - Gradle APK rebuild blocked by host memory

- Where: `frontend/android` -> `.\gradlew.bat assembleDebug --no-daemon`.
- Symptom: "Unable to start the daemon process ... insufficient memory for the
  Java Runtime Environment ... The paging file is too small".
- Environment: ~1.5-1.8 GB free of 15.9 GB; Roblox holds 2.2 GB, plus the Docker VM,
  browser and other apps.
- Attempts: default heap (1536m) failed; lowered to `-Xmx768m -XX:MaxMetaspaceSize=384m`
  and it failed again.
- Existing APK: the 19 Dec build (3.65 MB) predates the local-only `server.url`
  configuration, so it is not rebuilt with it yet.
- To unblock: close memory-heavy apps (Roblox, extra browser tabs), then re-run the
  gradle command; everything else is already committed.

## 2026-12-20 - Frontend Vitest and Vite build crash with native OOM

- Where: item B3 frontend checks (`npx vitest run`, `npm run build`) in `frontend/`.
- Symptom: native Node abort (`exit -1073740791` / `-2147483645`,
  "Fatal JavaScript out of memory").
- Environment: host has 15.9 GB RAM with ~1.8 GB free; `vmmemWSL` (Docker VM)
  ~2.75 GB, Roblox 2.2 GB, plus browser, Claude and OpenCode processes.
- Attempts: default run, single-fork run, threads single-thread run, and capped
  heap (`--max-old-space-size=768 --max-semi-space-size=16`) - all crashed for
  tests/build. ESLint passes with the capped heap and TypeScript passes.
- Not a code failure: typecheck is clean and the backend suite (113 tests) passes.
- To unblock: close memory-heavy apps (Roblox alone holds 2.2 GB), then re-run
  `npm --prefix frontend run test -- --run` and `npm --prefix frontend run build`.

## 2026-12-20 - Intermittent shell/Docker hangs

Some `docker`/`curl` commands hang indefinitely in this environment (also seen in
earlier sessions); killing and retrying in a fresh short command usually works.
No container data was affected.
