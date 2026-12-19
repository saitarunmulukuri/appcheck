# Blockers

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
