"""Probe the private MobSF API without exposing credentials.

This script is mounted read-only into the one-off ``mobsf-probe`` Compose
service. It prints statuses and counts only; it never prints the API key,
request headers, or raw response bodies.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any


def request_json(url: str, api_key: str | None) -> tuple[int, Any]:
    """Send a GET request and return the HTTP status and decoded JSON body."""
    headers = {"Accept": "application/json"}
    if api_key is not None:
        headers["Authorization"] = api_key

    request = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            status = int(response.status)
            body = response.read()
    except urllib.error.HTTPError as exc:
        status = int(exc.code)
        body = exc.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        reason = getattr(exc, "reason", type(exc).__name__)
        raise RuntimeError(f"request failed: {url} ({reason})") from None

    try:
        decoded: Any = json.loads(body.decode("utf-8")) if body else None
    except (UnicodeDecodeError, json.JSONDecodeError):
        decoded = None
    return status, decoded


def count_scan_entries(payload: Any) -> int:
    """Count scan entries without printing any response contents."""
    if isinstance(payload, list):
        return len(payload)
    if isinstance(payload, dict):
        list_values = [value for value in payload.values() if isinstance(value, list)]
        if list_values:
            return sum(len(value) for value in list_values)
        return len(payload)
    return 0


def main() -> int:
    base_url = os.environ.get("MOBSF_BASE_URL", "").rstrip("/")
    api_key = os.environ.get("MOBSF_API_KEY", "")
    if not base_url or not api_key:
        print("probe=FAIL missing required environment (values masked)")
        return 1

    print(f"mobsf_base_url={base_url}")
    print("credentials=loaded (values masked)")
    endpoint = f"{base_url}/api/v1/scans"

    unauth_status, unauth_payload = request_json(endpoint, None)
    unauth_rejected = (
        unauth_status == 401
        and isinstance(unauth_payload, dict)
        and "error" in unauth_payload
    )
    print(f"unauthenticated_status={unauth_status} rejected={unauth_rejected}")

    auth_status, auth_payload = request_json(endpoint, api_key)
    authenticated = auth_status == 200 and isinstance(auth_payload, (list, dict))
    scan_entries = count_scan_entries(auth_payload)
    print(
        f"authenticated_status={auth_status} response_ok={authenticated} "
        f"scan_entries={scan_entries}"
    )

    root_status, _ = request_json(f"{base_url}/", None)
    api_only = root_status == 404
    print(f"web_root_status={root_status} api_only={api_only}")

    passed = unauth_rejected and authenticated and api_only
    print(f"mobsf_probe={'PASS' if passed else 'FAIL'}")
    return 0 if passed else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except RuntimeError as error:
        print(f"probe=FAIL {error}")
        sys.exit(1)
