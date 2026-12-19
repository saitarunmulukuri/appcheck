# MobSF API Notes

Verified against the running MobSF v4.7.1 container (pinned by digest in
`docker-compose.yml`).

## Version and authentication

- MobSF v4.7.1. The REST API key is supplied through the `MOBSF_API_KEY` environment
  variable and is read with the header `Authorization: <key>` (MobSF also accepts
  `X-Mobsf-Api-Key`). The middleware uses a constant-time comparison.
- PayShield's own API never asks a client for the MobSF key. Only the backend and worker
  talk to MobSF, over the private `payshield-internal` network.
- MobSF runs with `MOBSF_API_ONLY=1`, so the web UI routes are not registered. The root
  path `/` returns HTTP 500 in this mode; that is expected and is not a health signal.
  Use `/api/v1/scans` for health checks.

## Endpoints confirmed in the v4.7.1 source

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/v1/upload` | POST | Upload an APK; returns a MobSF scan hash |
| `/api/v1/scan` | POST | Start a synchronous scan for an uploaded hash |
| `/api/v1/report_json` | POST | Fetch the JSON report |
| `/api/v1/delete_scan` | POST | Delete a scan |
| `/api/v1/scans` | GET | List recent scans (used as a health probe) |

These are MobSF's internal endpoints. PayShield's public API is separate:
`POST /api/v1/scans` (202) and `GET /api/v1/scans/{scan_id}`.

## Runtime behaviour

- The container runs `scripts/entrypoint.sh`, which applies Django migrations and then
  starts a single gunicorn process (`--workers=1 --threads=10 --timeout=3600`). There is
  no separate DjangoQ worker process.
- PayShield calls MobSF synchronously from its own worker; MobSF's queue is left
  disabled (`MOBSF_ASYNC_ANALYSIS=0`).

## Internet access limitation

MobSF and Redis run on `payshield-internal`, a Docker network with `Internal: true`, so
they have no outbound internet access. This is intentional for isolation, but it means
optional MobSF enrichments that need the internet may fail or be skipped, including:

- VirusTotal lookups/upload (disabled by default; `MOBSF_VT_ENABLED=0`),
- malware-domain and URL reputation list updates (Maltrail/URLhaus data used by the
  domain malware scan),
- tracker/Exodus and AppMonsta lookups,
- MobSF's own update check (it logs "Internet Not Available. Skipping Update check").

Core static APK analysis does not need these services. Any report generated while the
network is isolated must state that these optional checks were unavailable, and must
not claim their results.
