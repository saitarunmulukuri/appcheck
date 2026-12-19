# Item 2 report - visible demo page (Task 5)

## Implemented

- `frontend/src/lib/api.ts`: typed client for the real PayShield API.
- `frontend/src/App.tsx`: upload form, live scan status (3 s refresh while
  non-terminal), scans table, findings table with severity filter and counts.
- CORS on the backend limited to `http://localhost:5173`.
- `docs/DEMO.md`: exact steps and the screenshot list for the presentation.

No fake data: every value comes from `http://127.0.0.1:8000/api/v1`.

## Frontend checks (raw)

```
ESLint         exit code: 0
Prettier       All matched files use Prettier code style!
TypeScript     exit code: 0
Vitest         1 test file, 2 tests passed
Vite build     ✓ 1580 modules transformed.
               dist/index.html                   0.52 kB │ gzip:  0.32 kB
               dist/assets/index-CtPiNN4b.css   10.12 kB │ gzip:  2.73 kB
               dist/assets/index-C4KvbX7f.js   195.22 kB │ gzip: 61.50 kB
               ✓ built in 4.18s
```

## CORS verified live

```
Origin: http://localhost:5173  ->  access-control-allow-origin: http://localhost:5173
Origin: http://evil.example    ->  (no access-control-allow-origin header)
```

## Disk after builds

```
Name FreeGB
---- ------
C      3.35
D     13.58
```
