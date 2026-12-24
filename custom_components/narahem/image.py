"""Each member's profile photo, also shown on the map."""

from __future__ import annotations

from datetime import UTC, datetime

from homeassistant.components.image import ImageEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .entity import NaraHemMemberEntity, add_member_entities


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds a photo entity for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemPhoto(hass, coordinator, member)],
    )


class NaraHemPhoto(NaraHemMemberEntity, ImageEntity):
    """The member's photo, fetched from the server when Home Assistant shows it."""

    def __init__(self, hass: HomeAssistant, coordinator, member_id: str) -> None:
        """Sets up both parents: the member entity and the image entity."""
        NaraHemMemberEntity.__init__(self, coordinator, member_id, "photo")
        ImageEntity.__init__(self, hass)
        self._attr_image_last_updated = datetime.now(UTC)

    async def async_image(self) -> bytes | None:
        """Returns the photo's bytes, or None if the member has none."""
        photo = await self.coordinator.api.photo(self.member_id)
        if photo is None:
            return None
        self._attr_content_type = photo[0]
        return photo[1]
