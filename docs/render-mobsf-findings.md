# Can MobSF run on Render? Findings (2026-12-20)

Read-only investigation. Nothing was deployed and no setting was changed.

## Real memory numbers

| What | Value | Source |
|---|---|---|
| Render free web service RAM | **512 MB** | render.com/pricing, fetched 2026-12-20 |
| Render paid web service tiers | 512 MB $7/mo, 2 GB $25/mo, 4 GB $85/mo, 8 GB $135/mo | same page |
| Render free Postgres / Key Value | 256 MB / 25 MB | same page |
| MobSF image on disk | **2.56 GB** (711.9 MB compressed pull) | `docker images` on this machine |
| MobSF idle RAM observed | 189-547 MB | `docker stats` during this project |
| MobSF working RAM during a scan | 512 MB-1 GB (spikes higher) | plan brief + project measurements; the compose limit is 3 GB |
| MobSF extracted size | ~2.5-3.5 GB | plan brief |

## Conclusion: it does not fit on the free tier

The free web service has 512 MB RAM. MobSF alone needs 512 MB-1 GB to work and
2.5-3.5 GB of disk; scans push memory far past 512 MB. **MobSF was not deployed.**
This is the expected answer: APK scanning stays on the local stack.

## What a paid tier would cost (approximate, from Render's published prices)

| Setup | Monthly cost |
|---|---|
| MobSF on 2 GB (tight) + free API/DB/KV | **~$25/mo** |
| MobSF on 4 GB (comfortable) + free API/DB/KV | **~$85/mo** |
| Full paid-small: MobSF 2 GB, API 512 MB, Postgres 256 MB, Key Value 256 MB | **~$48/mo** |
| Full paid-comfortable: MobSF 4 GB + the same | **~$108/mo** |

Plus disks when persistent storage is needed ($0.25/GB/mo). Note Render's workspace
plan is $0 (Hobby) with compute billed per service.

## Audit of the current deployment (read-only)

- **SYNC_FALLBACK**: confirmed working. An evidence import on the public URL returned
  `{"status":"Completed","row_count":2}` inline (no worker exists on Render, so only
  the sync path can explain it).
- **Auth**: `GET /api/v1/config` -> **401** without the key, **200** with it.
- **Evidence import end-to-end**: PASS - import Completed (2 rows), transactions
  returned, one `missing_confirmation` flag with its recommendation, DELETE 204.
  The test import was removed afterwards.
- Nothing was deployed, no paid setting was changed, and the local Docker stack was
  not touched.

## Recommended follow-ups (need approval)

- Keep the free deployment evidence-only, or approve a ~$25-85/mo Render tier if the
  scanner must be public.
- Rotate the shared API key after the expo (it was pasted into a chat).
