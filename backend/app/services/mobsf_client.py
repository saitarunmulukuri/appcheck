import json
from pathlib import Path
from typing import Any

import httpx

UPLOAD_TIMEOUT = 300.0
SCAN_TIMEOUT = 1800.0
REPORT_TIMEOUT = 300.0


class MobsfError(Exception):
    """A MobSF request failed or returned an unusable response."""


class MobsfClient:
    """Minimal synchronous client for the MobSF REST API.

    The API key is sent only on server-to-server calls and is never logged.
    """

    def __init__(
        self,
        base_url: str,
        api_key: str,
        *,
        transport: httpx.BaseTransport | None = None,
        scan_timeout: float = SCAN_TIMEOUT,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._client = httpx.Client(timeout=scan_timeout, transport=transport)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "MobsfClient":
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()

    def _headers(self) -> dict[str, str]:
        return {"Authorization": self._api_key}

    def _check(self, response: httpx.Response, action: str) -> None:
        if response.status_code != 200:
            raise MobsfError(f"MobSF {action} returned HTTP {response.status_code}")

    def upload_apk(self, apk_path: Path) -> str:
        """Upload an APK and return MobSF's scan hash."""
        with apk_path.open("rb") as handle:
            response = self._client.post(
                f"{self._base_url}/api/v1/upload",
                headers=self._headers(),
                files={"file": (apk_path.name, handle, "application/octet-stream")},
                timeout=UPLOAD_TIMEOUT,
            )
        self._check(response, "upload")
        try:
            payload: dict[str, Any] = response.json()
        except json.JSONDecodeError as exc:
            raise MobsfError("MobSF upload returned invalid JSON") from exc
        file_hash = payload.get("hash")
        if not isinstance(file_hash, str) or not file_hash:
            raise MobsfError("MobSF upload response did not contain a hash")
        return file_hash

    def start_scan(self, file_hash: str) -> None:
        """Run a synchronous MobSF scan for an uploaded hash."""
        response = self._client.post(
            f"{self._base_url}/api/v1/scan",
            headers=self._headers(),
            data={"hash": file_hash},
        )
        self._check(response, "scan")

    def fetch_json_report(self, file_hash: str) -> str:
        """Return the raw JSON report text for a scanned hash."""
        response = self._client.post(
            f"{self._base_url}/api/v1/report_json",
            headers=self._headers(),
            data={"hash": file_hash},
            timeout=REPORT_TIMEOUT,
        )
        self._check(response, "report")
        text = response.text
        try:
            json.loads(text)
        except json.JSONDecodeError as exc:
            raise MobsfError("MobSF report was not valid JSON") from exc
        return text

    def delete_scan(self, file_hash: str) -> bool:
        """Ask MobSF to delete its copy of a scan; True when acknowledged."""
        response = self._client.post(
            f"{self._base_url}/api/v1/delete_scan",
            headers=self._headers(),
            data={"hash": file_hash},
        )
        return response.status_code == 200
