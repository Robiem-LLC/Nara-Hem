"""The Nära Hem page in Home Assistant's sidebar, and the websocket commands it uses.

The page (frontend/narahem-panel.js) shows the household like Nära Hem's web app: everyone on a
map, their trips with routes, and the member list, where a key allowed to manage members can
invite, re-invite and revoke them. Only Home Assistant administrators see it, since it shows
where everyone is.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from .api import NaraHemError
from .const import DOMAIN

PANEL = "narahem"
STATIC = "/narahem_frontend"
FOLDER = Path(__file__).parent / "frontend"
REGISTERED = f"{DOMAIN}_panel"


def _fingerprint() -> str:
    """A short hash of the page's script, so browsers fetch it again whenever it changes."""
    return hashlib.sha256((FOLDER / "narahem-panel.js").read_bytes()).hexdigest()[:12]


async def async_register(hass: HomeAssistant) -> None:
    """Adds the page and its websocket commands, once however many households there are."""
    if hass.data.get(REGISTERED):
        return
    hass.data[REGISTERED] = True
    fingerprint = await hass.async_add_executor_job(_fingerprint)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC, str(FOLDER), cache_headers=False)]
    )
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL,
        webcomponent_name="narahem-panel",
        sidebar_title="Nära Hem",
        sidebar_icon="mdi:home-account",
        module_url=f"{STATIC}/narahem-panel.js?v={fingerprint}",
        require_admin=True,
        config={"static": STATIC},
    )
    for command in (
        households,
        household,
        maps,
        trips,
        accounts,
        show,
        invite,
        resend,
        revoke,
        ring,
    ):
        websocket_api.async_register_command(hass, command)


@callback
def async_unregister(hass: HomeAssistant) -> None:
    """Removes the page once no household is set up. The commands stay until restart."""
    if hass.data.get(REGISTERED) and not hass.config_entries.async_loaded_entries(DOMAIN):
        frontend.async_remove_panel(hass, PANEL)
        hass.data[REGISTERED] = False


def _coordinator(hass: HomeAssistant, entry_id: str):
    """Returns a loaded household's coordinator, or None."""
    entry = hass.config_entries.async_get_entry(entry_id)
    if not entry or entry.domain != DOMAIN or entry.state is not ConfigEntryState.LOADED:
        return None
    return entry.runtime_data


async def _run(hass, connection, msg, work) -> None:
    """Runs work(coordinator) for the message's household and sends its result, or the
    server's reason it couldn't.
    """
    coordinator = _coordinator(hass, msg["entry_id"])
    if coordinator is None:
        connection.send_error(msg["id"], "not_found", "That household isn't set up")
        return
    try:
        result = await work(coordinator)
    except NaraHemError as error:
        connection.send_error(msg["id"], "refused", str(error))
        return
    connection.send_result(msg["id"], result)


def _entities(hass: HomeAssistant, household: str, member: str) -> dict[str, str | None]:
    """Returns the member's tracker and photo entity IDs, for photos and links."""
    registry = er.async_get(hass)
    found = {}
    for platform, key in (("device_tracker", "location"), ("image", "photo")):
        found[key] = registry.async_get_entity_id(platform, DOMAIN, f"{household}_{member}_{key}")
    return found


@websocket_api.websocket_command({vol.Required("type"): "narahem/households"})
@websocket_api.require_admin
@callback
def households(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Lists the households set up, for the page's household picker."""
    connection.send_result(
        msg["id"],
        [
            {
                "entry_id": entry.entry_id,
                "title": entry.title,
                "manage": bool(entry.runtime_data.data["key"].get("manage")),
            }
            for entry in hass.config_entries.async_loaded_entries(DOMAIN)
        ],
    )


@websocket_api.websocket_command(
    {vol.Required("type"): "narahem/household", vol.Required("entry_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def household(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Returns the household as last fetched: members with their entities, places and alerts."""

    async def work(coordinator):
        data = coordinator.data
        house = data["household"]["id"]
        return {
            "household": data["household"],
            "manage": bool(data["key"].get("manage")),
            "places": data.get("places", []),
            "alerts": data.get("alerts", []),
            "members": [
                dict(m, entities=_entities(hass, house, m["id"])) for m in data["members"].values()
            ],
        }

    await _run(hass, connection, msg, work)


@websocket_api.websocket_command(
    {vol.Required("type"): "narahem/maps", vol.Required("entry_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def maps(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Returns the map Nära Hem's web app uses, so the page shows the same one."""
    await _run(hass, connection, msg, lambda coordinator: coordinator.api.maps())


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/trips",
        vol.Required("entry_id"): str,
        vol.Required("member_id"): str,
        vol.Optional("days", default=7): vol.All(int, vol.Range(min=1, max=366)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def trips(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Returns a member's trips with their routes."""
    await _run(
        hass,
        connection,
        msg,
        lambda coordinator: coordinator.api.trips(msg["member_id"], msg["days"]),
    )


@websocket_api.websocket_command(
    {vol.Required("type"): "narahem/accounts", vol.Required("entry_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def accounts(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Returns everyone in the household (keys allowed to manage members)."""
    await _run(hass, connection, msg, lambda coordinator: coordinator.api.accounts())


def _then_refresh(call):
    """Makes work that changes the household, then fetches it again so the page and entities
    catch up.
    """

    async def work(coordinator):
        result = await call(coordinator)
        await coordinator.async_request_refresh()
        return result

    return work


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/show",
        vol.Required("entry_id"): str,
        vol.Required("members"): [str],
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def show(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Changes who Home Assistant shows."""
    await _run(hass, connection, msg, _then_refresh(lambda c: c.api.show(msg["members"])))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/invite",
        vol.Required("entry_id"): str,
        vol.Required("contact"): vol.All(str, vol.Length(min=3, max=254)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def invite(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Invites someone by email address or phone number."""
    await _run(hass, connection, msg, _then_refresh(lambda c: c.api.invite(msg["contact"].strip())))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/resend",
        vol.Required("entry_id"): str,
        vol.Required("account_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def resend(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Sends a pending member their invitation again."""
    await _run(hass, connection, msg, lambda c: c.api.resend(msg["account_id"]))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/revoke",
        vol.Required("entry_id"): str,
        vol.Required("account_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def revoke(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Revokes a member: their sign-in and phones stop at once."""
    await _run(hass, connection, msg, _then_refresh(lambda c: c.api.revoke(msg["account_id"])))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "narahem/ring",
        vol.Required("entry_id"): str,
        vol.Required("member_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ring(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Rings a member's phone."""

    async def work(coordinator):
        await coordinator.api.ring(msg["member_id"])
        return {"ringing": True}

    await _run(hass, connection, msg, work)
