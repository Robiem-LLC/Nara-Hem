"""Each member on Home Assistant's map, from the latest location their phone shared."""

from __future__ import annotations

from typing import Any

from homeassistant.components.device_tracker import SourceType, TrackerEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .const import DOMAIN
from .entity import NaraHemMemberEntity, add_member_entities


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds a tracker for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemTracker(coordinator, member, "location")],
    )


class NaraHemTracker(NaraHemMemberEntity, TrackerEntity):
    """Where the member's phone is. Home Assistant's zones decide home or away."""

    _attr_source_type = SourceType.GPS
    _attr_name = None

    @property
    def latitude(self) -> float | None:
        """Returns the latitude, or None while the member isn't sharing."""
        return self.location.get("lat")

    @property
    def longitude(self) -> float | None:
        """Returns the longitude, or None while the member isn't sharing."""
        return self.location.get("lon")

    @property
    def location_accuracy(self) -> float:
        """Returns how far off the fix may be, in metres."""
        return self.location.get("accuracy") or 0

    @property
    def entity_picture(self) -> str | None:
        """Shows the member's photo on the map, through their photo entity."""
        registry = er.async_get(self.hass)
        photo = registry.async_get_entity_id(
            "image", DOMAIN, self.unique_id.removesuffix("_location") + "_photo"
        )
        state = self.hass.states.get(photo) if photo else None
        return state.attributes.get("entity_picture") if state else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Adds the Nära Hem place the member is at."""
        place = self.member.get("place") or {}
        return {"place": place.get("name")}
