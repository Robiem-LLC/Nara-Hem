"""A button that rings each member's phone, like Find my phone in the app."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import NaraHemConfigEntry
from .api import NaraHemError
from .entity import NaraHemMemberEntity, add_member_entities


async def async_setup_entry(
    hass: HomeAssistant, entry: NaraHemConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Adds a ring button for each member."""
    coordinator = entry.runtime_data
    add_member_entities(
        entry,
        coordinator,
        async_add_entities,
        lambda member: [NaraHemRingButton(coordinator, member, "ring")],
    )


class NaraHemRingButton(NaraHemMemberEntity, ButtonEntity):
    """Rings the member's phone for up to 2 minutes, even when it's on silent."""

    @property
    def available(self) -> bool:
        """Available while the member's phone has Find my phone turned on."""
        return super().available and bool((self.member.get("phone") or {}).get("can_ring"))

    async def async_press(self) -> None:
        """Asks the server to ring the phone, showing its reason if it can't."""
        try:
            await self.coordinator.api.ring(self.member_id)
        except NaraHemError as error:
            raise HomeAssistantError(str(error)) from error
