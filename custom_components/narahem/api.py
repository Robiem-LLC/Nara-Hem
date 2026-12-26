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

    async def _json(self, method: str, path: str, **kwargs: Any) -> Any:
        """Sends a request and returns its JSON, raising NaraHemRefused with the server's reason
        when it says no (a key that can't manage, someone already invited, a phone that can't
        ring).
        """
        response = await self._request(method, path, **kwargs)
        try:
            data = await response.json(content_type=None)
        except ValueError:
            data = None
        if response.status in (403, 404, 409, 422, 429):
            detail = data.get("detail") if isinstance(data, dict) else None
            raise NaraHemRefused(detail if isinstance(detail, str) else "The server said no")
        if response.status >= 300 or data is None:
            raise NaraHemError(f"The server answered {response.status}")
        return data

    async def ring(self, member: str) -> None:
        """Rings a member's phone, raising NaraHemRefused with the server's reason if it can't."""
        await self._json("POST", f"members/{member}/ring", json={})

    async def maps(self) -> dict[str, Any]:
        """Returns the map the web app uses: Google Maps with the server's key, or OpenStreetMap."""
        return await self._json("GET", "maps")

    async def trips(self, member: str, days: int) -> dict[str, Any]:
        """Returns a member's trips of the last days, newest first, with their routes."""
        return await self._json("GET", f"members/{member}/trips", params={"days": days})

    async def accounts(self) -> dict[str, Any]:
        """Returns everyone in the household with their status and phones, and whether the key
        shows everyone (managing keys).
        """
        return await self._json("GET", "accounts")

    async def show(self, members: list[str], everyone: bool = False) -> dict[str, Any]:
        """Sets who this key shows in Home Assistant, or everyone, including people who join
        later.
        """
        return await self._json("PUT", "members", json={"members": members, "everyone": everyone})

    async def invite(self, contact: str) -> dict[str, Any]:
        """Invites someone by email address or phone number."""
        return await self._json("POST", "invitations", json={"contact": contact})

    async def resend(self, account: str) -> dict[str, Any]:
        """Sends a pending member their invitation again."""
        return await self._json("POST", f"accounts/{account}/invitation", json={})

    async def revoke(self, account: str) -> dict[str, Any]:
        """Revokes a member: their sign-in and phones stop at once."""
        return await self._json("POST", f"accounts/{account}/revoke", json={})

    async def add_place(self, place: dict[str, Any]) -> dict[str, Any]:
        """Adds a saved place: name, lat, lon and radius in metres."""
        return await self._json("POST", "places", json=place)

    async def change_place(self, place_id: str, place: dict[str, Any]) -> dict[str, Any]:
        """Changes a saved place's name, center or radius."""
        return await self._json("PUT", f"places/{place_id}", json=place)

    async def delete_place(self, place_id: str) -> dict[str, Any]:
        """Deletes a saved place."""
        return await self._json("POST", f"places/{place_id}/delete", json={})

    async def settings(self) -> dict[str, Any]:
        """Returns the email, text message, storage and push settings, without secrets."""
        return await self._json("GET", "settings")

    async def change_setting(self, action: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Changes or tests one setting, such as "mail" or "retention"."""
        return await self._json("POST", f"settings/{action}", json=payload)
