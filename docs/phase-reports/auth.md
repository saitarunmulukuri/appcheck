# Auth report - shared API key

## Implemented

- `Settings.payshield_api_key` (`PAYSHIELD_API_KEY`, `SecretStr`); production
  validation now refuses to start without both `MOBSF_API_KEY` and
  `PAYSHIELD_API_KEY`.
- `app/core/security.py`: `require_api_key` dependency with
  `hmac.compare_digest`, applied to the whole `/api/v1` router. Missing or wrong
  key -> `401 {"detail":"Invalid or missing API key"}` with a
  `WWW-Authenticate: X-API-Key` header. `/health/*` and `/docs` stay open.
- CORS: `X-API-Key` explicitly allowed; `PATCH` added to the methods.
- Frontend: `api.ts` sends `X-API-Key` from localStorage on every call
  (including DELETE); the Dashboard has an "API access key" card to paste/save it.
  The card states plainly that this is one shared key, not individual accounts.
- Compose passes `PAYSHIELD_API_KEY` to the backend and worker.
- `.env` holds a generated 64-character key (never printed); `.env.example` has a
  placeholder.

## Tests

`tests/test_api_key_auth.py` (5 tests): every API route 401 without the key,
401 with a wrong key, 200 with the right key on scans and config, health open,
and neither the configured nor the attempted key is echoed in the response.
`tests/test_config.py` updated: production requires both keys.

## Raw checks

```
Backend
pytest                 119 passed, 1 skipped, 1 warning
ruff check .           All checks passed!
ruff format --check .  88 files already formatted
mypy app               Success: no issues found in 61 source files

Frontend
ESLint                 exit: 0
Prettier               All matched files use Prettier code style!
TypeScript             exit: 0
Vitest                 9 files passed (single fork)
Vite build             ✓ built in 3.16s
```

## Live proof (key value never printed)

```
GET /api/v1/config WITHOUT key -> HTTP 401
WRONG key                      -> HTTP 401
CORRECT key                    -> HTTP 200
HEALTH (no key)                -> HTTP 200
```

## Disk

```
After backend build: C 4.40 GB  D 12.88 GB
After compose up:    C 4.39 GB  D 12.87 GB
```

## Not done

No deployment (Render or otherwise). Per the instruction, tomorrow's demo stays on
the local hotspot setup with the full stack; the Render decision waits until after
the meeting.
