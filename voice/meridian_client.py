"""Async read-only & dry-run preview HTTP client for Meridian's API.

This client intentionally exposes NO write-execution endpoint (POST /api/commands);
all writes are staged via POST /api/voice/preview and confirmed by clicking in the UI.
"""

from __future__ import annotations

from typing import Any

import httpx


class MeridianApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


class MeridianClient:
    def __init__(
        self,
        base_url: str,
        token: str,
        client: httpx.AsyncClient | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self._owns_client = client is None
        self._client = client or httpx.AsyncClient(timeout=15.0)

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "x-meridian": "1",
        }

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def _request(self, method: str, path: str, json_body: Any = None) -> tuple[int, dict[str, Any]]:
        url = f"{self.base_url}/api{path}"
        resp = await self._client.request(method, url, headers=self._headers(), json=json_body)
        try:
            data = resp.json()
        except Exception:
            data = {"error": resp.text or "Unexpected server response."}
        return resp.status_code, data

    async def get_summary(self) -> dict[str, Any]:
        status, data = await self._request("GET", "/voice/summary")
        if status >= 400:
            raise MeridianApiError(status, data.get("error", "Could not read workspace summary."))
        return data

    async def preview_command(self, command: dict[str, Any]) -> dict[str, Any]:
        status, data = await self._request("POST", "/voice/preview", json_body=command)
        if status >= 400 and "ok" not in data:
            return {"ok": False, "status": status, "error": data.get("error", "Preview failed.")}
        return data

    async def explain_options(self, po: str) -> dict[str, Any]:
        status, data = await self._request("POST", "/ai/explain", json_body={"po": po})
        if status >= 400:
            raise MeridianApiError(status, data.get("error", "Could not explain options."))
        return data

    async def draft_email(self, po: str) -> dict[str, Any]:
        status, data = await self._request("POST", "/ai/draft", json_body={"po": po})
        if status >= 400:
            raise MeridianApiError(status, data.get("error", "Could not draft email opening."))
        return data
