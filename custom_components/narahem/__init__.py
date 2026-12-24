"""Nära Hem: a self-hosted household's members in Home Assistant.

Each member the household's admin shares with Home Assistant becomes a device with a tracker
on the map, the saved place they're at, their battery, whether they're driving, their last
trip, their alerts and a button that rings their phone. See docs/home-assistant.md.
"""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_URL, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import NaraHemApi
from .const import CONF_KEY
from .coordinator import NaraHemCoordinator

PLATFORMS = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.DEVICE_TRACKER,
    Platform.EVENT,
    Platform.IMAGE,
    Platform.SENSOR,
]

NaraHemConfigEntry = ConfigEntry[NaraHemCoordinator]


async def async_setup_entry(hass: HomeAssistant, entry: NaraHemConfigEntry) -> bool:
    """Connects to the household and sets up its members' entities."""
    api = NaraHemApi(async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_KEY])
    coordinator = NaraHemCoordinator(hass, entry, api)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: NaraHemConfigEntry) -> bool:
    """Removes the household's entities."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
