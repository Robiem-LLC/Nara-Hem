"""Fetches the household every 30 seconds and announces new alerts."""

from __future__ import annotations

import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import NaraHemApi, NaraHemAuthError, NaraHemError
from .const import ALERT_EVENT, DOMAIN, SCAN_INTERVAL

_LOGGER = logging.getLogger(__name__)


class NaraHemCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Holds the latest household answer. data["members"] is keyed by member ID."""

    config_entry: ConfigEntry

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, api: NaraHemApi) -> None:
        """Sets up polling. Alerts already on the server when it starts aren't announced."""
        super().__init__(
            hass, _LOGGER, config_entry=entry, name=DOMAIN, update_interval=SCAN_INTERVAL
        )
        self.api = api
        self.seen_alerts: set[str] | None = None
        # Called with each new alert; the event entities listen here.
        self.alert_listeners: list = []

    async def _async_update_data(self) -> dict[str, Any]:
        """Fetches the household and announces alerts not seen before."""
        try:
            data = await self.api.household()
        except NaraHemAuthError as error:
            raise ConfigEntryAuthFailed(str(error)) from error
        except NaraHemError as error:
            raise UpdateFailed(str(error)) from error
        data["members"] = {m["id"]: m for m in data["members"]}
        alerts = data.get("alerts") or []
        ids = {alert["id"] for alert in alerts}
        if self.seen_alerts is not None:
            for alert in alerts:
                if alert["id"] not in self.seen_alerts:
                    self._announce(data, alert)
        # The server keeps a day of alerts, so remembering what it still lists is enough.
        self.seen_alerts = ids
        return data

    def _announce(self, data: dict[str, Any], alert: dict[str, Any]) -> None:
        """Fires the alert on the event bus and tells the member's event entity."""
        member = data["members"].get(alert["member"], {})
        self.hass.bus.async_fire(
            ALERT_EVENT,
            {
                "member_id": alert["member"],
                "member": member.get("name"),
                "kind": alert["kind"],
                "place": alert.get("place"),
                "text": alert.get("text"),
                "distance_m": alert.get("distance_m"),
                "max_speed_mps": alert.get("max_speed_mps"),
            },
        )
        for listener in self.alert_listeners:
            listener(alert)
