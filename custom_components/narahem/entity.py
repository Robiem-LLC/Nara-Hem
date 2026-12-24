"""What every member's entities share: their device and when they're available."""

from __future__ import annotations

from typing import Any

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import NaraHemCoordinator

PHONES = {"ios": "iPhone", "android": "Android phone"}


class NaraHemMemberEntity(CoordinatorEntity[NaraHemCoordinator]):
    """An entity about one household member, grouped under a device named after them."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: NaraHemCoordinator, member_id: str, key: str) -> None:
        """Names the entity after its member and what it shows."""
        super().__init__(coordinator)
        self.member_id = member_id
        member = coordinator.data["members"][member_id]
        household = coordinator.data["household"]
        self._attr_unique_id = f"{household['id']}_{member_id}_{key}"
        self._attr_translation_key = key
        phone = (member.get("phone") or {}).get("platform")
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, f"{household['id']}_{member_id}")},
            name=member["name"],
            manufacturer="Nära Hem",
            model=PHONES.get(phone, "Household member"),
            configuration_url=household.get("address"),
        )

    @property
    def member(self) -> dict[str, Any]:
        """Returns what the server last said about the member."""
        return self.coordinator.data["members"].get(self.member_id, {})

    @property
    def location(self) -> dict[str, Any]:
        """Returns the member's latest shared location, or {} when there's none."""
        return self.member.get("location") or {}

    @property
    def available(self) -> bool:
        """The member is available while the server answers and the key still sees them."""
        return super().available and self.member_id in self.coordinator.data["members"]


def add_member_entities(entry, coordinator: NaraHemCoordinator, add_entities, build) -> None:
    """Adds build(member_id)'s entities for every member, now and whenever the admin lets the
    key see someone new.
    """
    added: set[str] = set()

    def add_new() -> None:
        """Adds entities for members not seen before."""
        new = [m for m in coordinator.data["members"] if m not in added]
        added.update(new)
        add_entities([entity for member in new for entity in build(member)])

    add_new()
    entry.async_on_unload(coordinator.async_add_listener(add_new))
