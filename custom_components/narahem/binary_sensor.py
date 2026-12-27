"""Whether each member is driving, charging and sharing their location."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .entity import NaraHemMemberEntity, add_member_entities


@dataclass(frozen=True, kw_only=True)
class NaraHemBinaryDescription(BinarySensorEntityDescription):
    """A yes-or-no sensor and how to read it from a member."""

    value: Callable[[dict[str, Any]], bool | None]
    # A phone sometimes sends a location without this; keep the last value it did send.
    keep_last: bool = False


BINARY_SENSORS = (
    NaraHemBinaryDescription(
        key="driving",
        device_class=BinarySensorDeviceClass.MOVING,
        value=lambda m: m.get("driving"),
    ),
    NaraHemBinaryDescription(
        key="charging",
        device_class=BinarySensorDeviceClass.BATTERY_CHARGING,
        value=lambda m: (m.get("location") or {}).get("charging"),
        keep_last=True,
    ),
    NaraHemBinaryDescription(
        key="sharing",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda m: m.get("sharing"),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds the yes-or-no sensors for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemBinarySensor(coordinator, member, d) for d in BINARY_SENSORS],
    )


class NaraHemBinarySensor(NaraHemMemberEntity, BinarySensorEntity):
    """One yes-or-no fact about a member."""

    entity_description: NaraHemBinaryDescription

    def __init__(self, coordinator, member_id: str, description: NaraHemBinaryDescription) -> None:
        """Keeps the description that says how to read the value."""
        super().__init__(coordinator, member_id, description.key)
        self.entity_description = description
        self._last: bool | None = None

    @property
    def is_on(self) -> bool | None:
        """Returns the value from the server's latest answer, or the last one the phone sent
        when its newest location left it out.
        """
        value = self.entity_description.value(self.member)
        if not self.entity_description.keep_last or not self.member.get("location"):
            return value
        if value is not None:
            self._last = value
        return self._last
