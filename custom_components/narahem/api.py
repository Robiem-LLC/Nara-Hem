"""Talks to a Nära Hem server with a Home Assistant access key."""

from __future__ import annotations

from typing import Any

import aiohttp

from .const import API

TIMEOUT = aiohttp.ClientTimeout(total=15)


class NaraHemError(Exception):
    """The server couldn't be reached or gave an answer that doesn't make sense."""


class NaraHemAuthError(NaraHemError):
    """The server refused the key: it was revoked, mistyped or its admin is no longer one."""


class NaraHemRefused(NaraHemError):
    """The server refused a request and said why, like a phone with Find my phone off."""


class NaraHemApi:
    """The few calls the integration makes: the household, a member's photo and a ring."""

    def __init__(self, session: aiohttp.ClientSession, address: str, key: str) -> None:
        """Keeps the server's address (without a trailing slash) and the key."""
        self.address = address.rstrip("/")
        self._session = session
        self._key = key

    async def _request(self, method: str, path: str, **kwargs: Any) -> aiohttp.ClientResponse:
        """Sends one request and returns the response, raising for a refused key or no server."""
        headers = {"Authorization": "Bearer " + self._key}
        try:
            response = await self._session.request(
                method, self.address + API + path, headers=headers, timeout=TIMEOUT, **kwargs
            )
        except (aiohttp.ClientError, TimeoutError) as error:
            raise NaraHemError(f"Can't reach {self.address}: {error}") from error
        if response.status == 401:
            raise NaraHemAuthError("The server didn't accept the key")
        return response

    async def household(self) -> dict[str, Any]:
        """Returns the household, its places, the members this key sees and their alerts."""
        response = await self._request("GET", "household")
        if response.status != 200:
            raise NaraHemError(f"The server answered {response.status}")
        try:
            data = await response.json()
        except (aiohttp.ContentTypeError, ValueError) as error:
            raise NaraHemError("The server's answer wasn't Nära Hem's") from error
        if not isinstance(data, dict) or not isinstance(data.get("members"), list):
            raise NaraHemError("The server's answer wasn't Nära Hem's")
        return data

    async def photo(self, member: str) -> tuple[str, bytes] | None:
        """Returns a member's photo as (content type, bytes), or None if they have none."""
        response = await self._request("GET", f"members/{member}/photo")
        if response.status != 200:
            return None
        return response.content_type, await response.read()

    async def ring(self, member: str) -> None:
        """Rings a member's phone, raising NaraHemRefused with the server's reason if it can't."""
        response = await self._request("POST", f"members/{member}/ring", json={})
        if response.status == 409:
            detail = (await response.json(content_type=None) or {}).get("detail")
            raise NaraHemRefused(detail or "The phone can't be rung")
        if response.status != 200:
            raise NaraHemError(f"The server answered {response.status}")
