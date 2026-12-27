"""Each member's saved place, battery, speed, last trip and when they were last seen."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfLength, UnitOfSpeed
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .entity import NaraHemMemberEntity, add_member_entities


def when(milliseconds: int | float | None) -> datetime | None:
    """Turns the server's milliseconds since 1970 into a time Home Assistant shows."""
    return datetime.fromtimestamp(milliseconds / 1000, UTC) if milliseconds else None


def minute(milliseconds: int | float | None) -> datetime | None:
    """Like when(), to the minute: a phone checking in every few seconds while driving would
    otherwise fill the logbook with a change each time.
    """
    moment = when(milliseconds)
    return moment.replace(second=0, microsecond=0) if moment else None


def place(member: dict[str, Any]) -> str | None:
    """Returns the saved place the member is at, "Away" when at none, or None if unknown."""
    if not member.get("location"):
        return None
    return (member.get("place") or {}).get("name") or "Away"


def trip(member: dict[str, Any], key: str) -> Any:
    """Returns a value from the member's last trip, or None if they have none."""
    return (member.get("last_trip") or {}).get(key)


def scaled(value: float | None, factor: float) -> float | None:
    """Converts the server's metres and metres per second, keeping None as None."""
    return None if value is None else round(value * factor, 2)


@dataclass(frozen=True, kw_only=True)
class NaraHemSensorDescription(SensorEntityDescription):
    """A sensor and how to read its value from a member."""

    value: Callable[[dict[str, Any]], Any]
    attributes: Callable[[dict[str, Any]], dict[str, Any]] | None = None
    # A phone sometimes sends a location without this; keep the last value it did send.
    keep_last: bool = False


SENSORS = (
    NaraHemSensorDescription(key="place", value=place),
    NaraHemSensorDescription(
        key="battery",
        device_class=SensorDeviceClass.BATTERY,
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda m: (m.get("location") or {}).get("battery"),
        keep_last=True,
    ),
    NaraHemSensorDescription(
        key="speed",
        device_class=SensorDeviceClass.SPEED,
        native_unit_of_measurement=UnitOfSpeed.KILOMETERS_PER_HOUR,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value=lambda m: scaled((m.get("location") or {}).get("speed_mps"), 3.6),
    ),
    NaraHemSensorDescription(
        key="still_since",
        device_class=SensorDeviceClass.TIMESTAMP,
        # Nothing while driving: the server moves it with every location until they stop.
        value=lambda m: None if m.get("driving") else when(m.get("still_since")),
    ),
    NaraHemSensorDescription(
        key="last_seen",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda m: minute((m.get("location") or {}).get("captured_at")),
    ),
    NaraHemSensorDescription(
        key="last_trip_distance",
        device_class=SensorDeviceClass.DISTANCE,
        native_unit_of_measurement=UnitOfLength.KILOMETERS,
        suggested_display_precision=1,
        value=lambda m: scaled(trip(m, "distance_m"), 0.001),
        attributes=lambda m: {
            "from": trip(m, "start"),
            "to": trip(m, "end"),
            "started": when(trip(m, "started_at")),
        },
    ),
    NaraHemSensorDescription(
        key="last_trip_top_speed",
        device_class=SensorDeviceClass.SPEED,
        native_unit_of_measurement=UnitOfSpeed.KILOMETERS_PER_HOUR,
        suggested_display_precision=0,
        value=lambda m: scaled(trip(m, "max_speed_mps"), 3.6),
    ),
    NaraHemSensorDescription(
        key="last_trip_end",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda m: when(trip(m, "ended_at")),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds the sensors for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemSensor(coordinator, member, d) for d in SENSORS],
    )


class NaraHemSensor(NaraHemMemberEntity, SensorEntity):
    """One value about a member."""

    entity_description: NaraHemSensorDescription

    def __init__(self, coordinator, member_id: str, description: NaraHemSensorDescription) -> None:
        """Keeps the description that says how to read the value."""
        super().__init__(coordinator, member_id, description.key)
        self.entity_description = description
        self._last: Any = None

    @property
    def native_value(self) -> Any:
        """Returns the value from the server's latest answer, or the last one the phone sent
        when its newest location left it out.
        """
        value = self.entity_description.value(self.member)
        if not self.entity_description.keep_last or not self.member.get("location"):
            return value
        if value is not None:
            self._last = value
        return self._last

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Returns the extra details some sensors carry, like a trip's start and end."""
        if self.entity_description.attributes is None:
            return None
        return self.entity_description.attributes(self.member)
