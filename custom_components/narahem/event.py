"""Each member's household alerts: arriving at and leaving places."""

from __future__ import annotations

from typing import Any

from homeassistant.components.event import EventEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .entity import NaraHemMemberEntity, add_member_entities


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds an alerts entity for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemAlerts(coordinator, member, "alerts")],
    )


class NaraHemAlerts(NaraHemMemberEntity, EventEntity):
    """The alerts the household gets about this member, as they happen."""

    _attr_event_types = ["arrived", "left"]

    async def async_added_to_hass(self) -> None:
        """Starts listening for the member's new alerts."""
        await super().async_added_to_hass()
        listeners = self.coordinator.alert_listeners
        listeners.append(self._alert)
        self.async_on_remove(lambda: listeners.remove(self._alert))

    def _alert(self, alert: dict[str, Any]) -> None:
        """Records an alert about this member."""
        if alert["member"] != self.member_id or alert["kind"] not in self._attr_event_types:
            return
        self._trigger_event(
            alert["kind"],
            {
                "place": alert.get("place"),
                "text": alert.get("text"),
                "distance_m": alert.get("distance_m"),
                "max_speed_mps": alert.get("max_speed_mps"),
            },
        )
        self.async_write_ha_state()
