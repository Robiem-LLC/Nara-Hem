"""What a support request can safely include: the household's answer without the key or
anyone's coordinates.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.core import HomeAssistant

from . import NaraHemConfigEntry
from .const import CONF_KEY

REDACT = {CONF_KEY, "lat", "lon", "address", "name", "place", "text", "start", "end"}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: NaraHemConfigEntry
) -> dict[str, Any]:
    """Returns the entry's settings and the server's last answer, with private parts hidden."""
    return {
        "entry": async_redact_data(dict(entry.data), REDACT),
        "household": async_redact_data(entry.runtime_data.data, REDACT),
    }
