# Render deployment guide (prepared, not deployed)

Status: config ready. Nothing was deployed. The Render dashboard/CLI step is
yours. MobSF is **not** deployed: APK scanning stays on the local stack.

## Prerequisite: the code must be in a Git repo Render can read

This repository is currently local-only (`git remote -v` is empty). Render
deploys from a Git host (GitHub/GitLab/Bitbucket), so first:

1. Create a **private** GitHub repository (never public: `.env` is ignored, but
   keep it private anyway).
2. Push it:
   ```powershell
   git remote add origin https://github.com/<you>/payshield.git
   git push -u origin main
   ```
   (`gh repo create payshield --private --source . --push` does both if the
   GitHub CLI is installed and logged in.)

## Blueprint

`render.yaml` at the repository root defines:

- `payshield-api` - Docker web service from `backend/Dockerfile` (free plan),
  health check `/health/live`.
- `payshield-worker` - the RQ worker (`python -m app.workers.start`).
- `payshield-db` - free PostgreSQL.
- `payshield-kv` - free Key Value (Redis-compatible, needed by RQ).

Deploy with Dashboard -> **New -> Blueprint** and pick the repo, or
`render blueprint launch`.

## Environment variables (set these on both services)

| Variable | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | from the Render Postgres service (its `connectionString`); the app converts `postgresql://` to the psycopg driver automatically |
| `REDIS_URL` | from the Render Key Value service (`connectionString`) |
| `PAYSHIELD_API_KEY` | **the real value from your local `.env`** (`PAYSHIELD_API_KEY=`) - never a placeholder; without it the API would be open |
| `CORS_ORIGINS` | `http://localhost:5173,https://payshield-frontend-three.vercel.app` |
| `MOBSF_BASE_URL` | `http://127.0.0.1:9` (deliberately unreachable; the scanner is not deployed) |
| `MOBSF_API_KEY` | `disabled-scanner-not-deployed` (must be non-empty because production validates it) |
| `UPLOAD_DIR` | `/tmp/payshield/uploads` |
| `REPORTS_DIR` | `/tmp/payshield/reports` |
| `EVIDENCE_DIR` | `/tmp/payshield/uploads/evidence` |

The first backend start runs `alembic upgrade head` automatically against Postgres.

## After the URL exists

1. Update the Vercel proxy so the frontend reaches the API. In
   `frontend/vercel.json` add:
   ```json
   "rewrites": [
     { "source": "/api/:path*", "destination": "https://<your-render-url>/api/:path*" }
   ]
   ```
   then redeploy the frontend.
2. In the app, paste the shared key into the "API access key" card.
3. Verify from the internet:
   ```
   curl https://<render-url>/api/v1/config                      -> 401
   curl -H "X-API-Key: <key>" https://<render-url>/api/v1/config -> 200
   ```

## Honest limitations of the free tier

- **No persistent disk on free web services**: imported statement files and
  generated reports live on ephemeral storage and are lost on redeploy or
  restart. Postgres rows (imports, transactions, custody events) survive.
  For a durable demo, attach a paid disk (Render disks start at $0.25/GB/mo)
  or re-import after restarts.
- **Free services spin down** after inactivity, so the first request is slow.
- **Free Postgres** has a 256 MB limit and may have provider-side expiry
  policies - check the dashboard.
- **Free background workers** may not be offered; if the worker blueprint is
  rejected, either use a $7/mo worker or parse synchronously (not implemented).
- **APK scanning does not work here** - no MobSF. `/health/ready` will report
  `mobsf: unavailable` and scan uploads fail with a clear error.
- The shared API key is demo-sized auth (no per-user accounts, no rate limit),
  so keep only synthetic statements on this deployment.
