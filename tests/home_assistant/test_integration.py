"""The Nära Hem integration against a pretend server: adding it, its entities, alerts and rings."""

import json
from datetime import timedelta
from pathlib import Path

import pytest
import yaml
from conftest import KEY, URL
from homeassistant import config_entries
from homeassistant.const import CONF_URL, STATE_UNAVAILABLE
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.service_info.hassio import HassioServiceInfo
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_capture_events,
    async_fire_time_changed,
)

from custom_components.narahem.const import ALERT_EVENT, API, CONF_KEY, DOMAIN

HOUSEHOLD = URL + API + "household"
ROOT = Path(__file__).resolve().parents[2]
ADDONS = ROOT / "deploy/home-assistant"


async def add_entry(hass: HomeAssistant, aioclient_mock, household) -> MockConfigEntry:
    """Sets up the integration for the pretend household."""
    aioclient_mock.get(HOUSEHOLD, json=household)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="The Test Family",
        unique_id=household["household"]["id"],
        data={CONF_URL: URL, CONF_KEY: KEY},
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def refresh(hass: HomeAssistant, aioclient_mock, household) -> None:
    """Has the server give a new answer and lets the integration fetch it."""
    aioclient_mock.clear_requests()
    aioclient_mock.get(HOUSEHOLD, json=household)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=31))
    await hass.async_block_till_done()


async def test_user_adds_the_household(hass: HomeAssistant, aioclient_mock, household) -> None:
    aioclient_mock.get(HOUSEHOLD, json=household)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_URL: URL + "/", CONF_KEY: KEY}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "The Test Family"
    assert result["data"] == {CONF_URL: URL, CONF_KEY: KEY}
    assert aioclient_mock.mock_calls[0][3]["Authorization"] == "Bearer " + KEY


async def test_a_wrong_key_or_address_is_explained(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_URL: URL, CONF_KEY: "not-a-key"}
    )
    assert result["errors"] == {CONF_KEY: "invalid_key"}

    aioclient_mock.get(HOUSEHOLD, status=401)
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_URL: URL, CONF_KEY: KEY}
    )
    assert result["errors"] == {CONF_KEY: "invalid_key"}

    aioclient_mock.clear_requests()
    aioclient_mock.get(HOUSEHOLD, text="<html>a proxy's page</html>")
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_URL: URL, CONF_KEY: KEY}
    )
    assert result["errors"] == {"base": "cannot_connect"}


async def test_the_same_household_is_added_once(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    await add_entry(hass, aioclient_mock, household)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_URL: URL, CONF_KEY: KEY}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"


async def test_the_add_on_is_found_and_only_needs_a_key(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    inside = "http://local-narahem:8080"
    aioclient_mock.get(inside + API + "household", json=household)
    result = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": config_entries.SOURCE_HASSIO},
        data=HassioServiceInfo(
            config={"host": "local-narahem", "port": 8080},
            name="Nära Hem",
            slug="local_narahem",
            uuid="1234",
        ),
    )
    assert result["step_id"] == "hassio_confirm"
    again = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": config_entries.SOURCE_HASSIO},
        data=HassioServiceInfo(
            config={"host": "local-narahem", "port": 8080},
            name="Nära Hem",
            slug="local_narahem",
            uuid="5678",
        ),
    )
    assert again["reason"] == "already_in_progress", "a reinstall doesn't add a second card"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_KEY: KEY})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == {CONF_URL: inside, CONF_KEY: KEY}

    dev = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": config_entries.SOURCE_HASSIO},
        data=HassioServiceInfo(
            config={"host": "local-narahem-dev", "port": 8080},
            name="Nära Hem (dev)",
            slug="local_narahem_dev",
            uuid="9012",
        ),
    )
    assert dev["step_id"] == "hassio_confirm", "a second add-on is found too"
    known = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": config_entries.SOURCE_HASSIO},
        data=HassioServiceInfo(
            config={"host": "local-narahem", "port": 8080},
            name="Nära Hem",
            slug="local_narahem",
            uuid="3456",
        ),
    )
    assert known["reason"] == "already_configured", "an add-on already set up isn't offered again"


async def test_members_become_devices_with_entities(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    hass.config.latitude, hass.config.longitude = 45.5, -122.6
    await add_entry(hass, aioclient_mock, household)

    maya = hass.states.get("device_tracker.maya")
    assert maya.state == "home", "Home Assistant's own home zone decides"
    assert maya.attributes["latitude"] == 45.5
    assert maya.attributes["gps_accuracy"] == 8.0
    assert maya.attributes["place"] == "Home"
    assert hass.states.get("device_tracker.leo").state == "not_home"

    assert hass.states.get("sensor.maya_place").state == "Home"
    assert hass.states.get("sensor.leo_place").state == "Away"
    assert hass.states.get("sensor.maya_battery").state == "81"
    assert hass.states.get("binary_sensor.leo_driving").state == "on"
    assert hass.states.get("binary_sensor.leo_charging").state == "on"
    assert float(hass.states.get("sensor.leo_speed").state) == pytest.approx(48.24)
    trip = hass.states.get("sensor.maya_last_trip_distance")
    assert float(trip.state) == pytest.approx(12.07)
    assert trip.attributes["from"] == "School"
    assert trip.attributes["to"] == "Home"
    assert hass.states.get("sensor.leo_last_trip_distance").state == "unknown"

    assert hass.states.get("button.maya_ring_phone").state != STATE_UNAVAILABLE
    assert hass.states.get("button.leo_ring_phone").state == STATE_UNAVAILABLE


async def test_ring_phone_asks_the_server(hass: HomeAssistant, aioclient_mock, household) -> None:
    await add_entry(hass, aioclient_mock, household)
    maya = household["members"][0]["id"]
    aioclient_mock.post(URL + API + f"members/{maya}/ring", json={"status": "ringing"})
    await hass.services.async_call(
        "button", "press", {"entity_id": "button.maya_ring_phone"}, blocking=True
    )
    assert aioclient_mock.mock_calls[-1][0] == "POST"


async def test_a_refused_ring_says_why(hass: HomeAssistant, aioclient_mock, household) -> None:
    await add_entry(hass, aioclient_mock, household)
    maya = household["members"][0]["id"]
    aioclient_mock.post(
        URL + API + f"members/{maya}/ring",
        status=409,
        json={"detail": "Maya's phone has Find my phone turned off"},
    )
    with pytest.raises(HomeAssistantError, match="Find my phone turned off"):
        await hass.services.async_call(
            "button", "press", {"entity_id": "button.maya_ring_phone"}, blocking=True
        )


async def test_new_alerts_are_announced_once(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    household["alerts"] = [{"id": "old", "member": "a" * 32, "kind": "left", "place": "Work"}]
    await add_entry(hass, aioclient_mock, household)
    events = async_capture_events(hass, ALERT_EVENT)

    arrived = {
        "id": "new",
        "member": "a" * 32,
        "kind": "arrived",
        "place": "Home",
        "text": "Maya arrived at Home after a 7.5 mile drive, top speed 55 mph",
        "distance_m": 12070.0,
        "max_speed_mps": 24.6,
    }
    household["alerts"].append(arrived)
    await refresh(hass, aioclient_mock, household)
    assert [e.data["text"] for e in events] == [arrived["text"]], "the old one isn't news"
    alerts = hass.states.get("event.maya_alerts")
    assert alerts.attributes["event_type"] == "arrived"
    assert alerts.attributes["place"] == "Home"

    await refresh(hass, aioclient_mock, household)
    assert len(events) == 1


async def test_a_member_ticked_later_gets_entities(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    rosa = dict(household["members"][1], id="c" * 32, name="Grandma Rosa")
    await add_entry(hass, aioclient_mock, household)
    assert hass.states.get("device_tracker.grandma_rosa") is None
    household["members"].append(rosa)
    await refresh(hass, aioclient_mock, household)
    assert hass.states.get("device_tracker.grandma_rosa") is not None

    household["members"].pop()
    await refresh(hass, aioclient_mock, household)
    assert hass.states.get("device_tracker.grandma_rosa").state == STATE_UNAVAILABLE


async def test_drives_dont_crowd_the_logbook_and_battery_details_are_kept(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    maya = household["members"][0]
    maya["location"].update(captured_at=1798000045000, charging=True)
    await add_entry(hass, aioclient_mock, household)
    last_seen = hass.states.get("sensor.maya_last_seen").state
    assert last_seen.endswith(":00+00:00"), "to the minute, not every check-in"
    assert hass.states.get("sensor.maya_still_since").state != "unknown"

    # Driving, with a location that left out the battery details.
    maya["driving"] = True
    del maya["location"]["battery"], maya["location"]["charging"]
    await refresh(hass, aioclient_mock, household)
    assert hass.states.get("sensor.maya_still_since").state == "unknown"
    assert hass.states.get("sensor.maya_battery").state == "81"
    assert hass.states.get("binary_sensor.maya_charging").state == "on"

    # Not sharing at all: nothing is kept.
    maya["location"] = None
    await refresh(hass, aioclient_mock, household)
    assert hass.states.get("sensor.maya_battery").state == "unknown"


async def test_a_revoked_key_asks_for_a_new_one(
    hass: HomeAssistant, aioclient_mock, household
) -> None:
    entry = await add_entry(hass, aioclient_mock, household)
    aioclient_mock.clear_requests()
    aioclient_mock.get(HOUSEHOLD, status=401)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=31))
    await hass.async_block_till_done()
    flows = hass.config_entries.flow.async_progress()
    assert [f["step_id"] for f in flows] == ["reauth_confirm"]

    aioclient_mock.clear_requests()
    aioclient_mock.get(HOUSEHOLD, json=household)
    result = await hass.config_entries.flow.async_configure(
        flows[0]["flow_id"], {CONF_KEY: "nhha_new-key"}
    )
    assert result["reason"] == "reauth_successful"
    assert entry.data[CONF_KEY] == "nhha_new-key"


def test_the_integration_version_matches_the_release() -> None:
    manifest = json.loads((ROOT / "custom_components/narahem/manifest.json").read_text())
    assert manifest["version"] == (ROOT / "VERSION").read_text().strip()
    strings = (ROOT / "custom_components/narahem/strings.json").read_text()
    english = (ROOT / "custom_components/narahem/translations/en.json").read_text()
    assert strings == english, "translations/en.json is a copy of strings.json"


async def test_the_sidebar_page_is_for_administrators(
    hass: HomeAssistant, aioclient_mock, household, hass_ws_client, hass_read_only_access_token
) -> None:
    await add_entry(hass, aioclient_mock, household)
    panel = hass.data["frontend_panels"]["narahem"]
    assert panel.require_admin
    assert panel.config["_panel_custom"]["name"] == "narahem-panel"

    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "narahem/households"})
    reply = await client.receive_json()
    assert not reply["success"]
    assert reply["error"]["code"] == "unauthorized"


async def test_the_page_gets_the_household_and_trips(
    hass: HomeAssistant, aioclient_mock, household, hass_ws_client
) -> None:
    entry = await add_entry(hass, aioclient_mock, household)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "narahem/households"})
    reply = await client.receive_json()
    assert reply["result"] == [
        {"entry_id": entry.entry_id, "title": "The Test Family", "manage": False}
    ]

    await client.send_json_auto_id({"type": "narahem/household", "entry_id": entry.entry_id})
    data = (await client.receive_json())["result"]
    maya = next(m for m in data["members"] if m["name"] == "Maya")
    assert maya["entities"] == {"location": "device_tracker.maya", "photo": "image.maya_photo"}
    assert data["manage"] is False

    maya_id = household["members"][0]["id"]
    route = [[45.5, -122.6], [45.51, -122.61]]
    aioclient_mock.get(
        URL + API + f"members/{maya_id}/trips",
        json={"days": 7, "trips": [{"id": "t", "route": route}]},
    )
    await client.send_json_auto_id(
        {"type": "narahem/trips", "entry_id": entry.entry_id, "member_id": maya_id, "days": 7}
    )
    reply = await client.receive_json()
    assert reply["result"]["trips"][0]["route"] == route

    maps = {"provider": "google", "api_key": "synthetic-maps-key"}
    aioclient_mock.get(URL + API + "maps", json=maps)
    await client.send_json_auto_id({"type": "narahem/maps", "entry_id": entry.entry_id})
    assert (await client.receive_json())["result"] == maps


async def test_managing_members_passes_on_the_servers_answer(
    hass: HomeAssistant, aioclient_mock, household, hass_ws_client
) -> None:
    entry = await add_entry(hass, aioclient_mock, household)
    client = await hass_ws_client(hass)
    aioclient_mock.get(
        URL + API + "accounts",
        status=403,
        json={"detail": "This key can't manage members."},
    )
    await client.send_json_auto_id({"type": "narahem/accounts", "entry_id": entry.entry_id})
    reply = await client.receive_json()
    assert reply["error"] == {"code": "refused", "message": "This key can't manage members."}

    aioclient_mock.post(
        URL + API + "invitations", status=201, json={"invited": True, "account_id": "n" * 32}
    )
    before = len(aioclient_mock.mock_calls)
    await client.send_json_auto_id(
        {"type": "narahem/invite", "entry_id": entry.entry_id, "contact": " new@example.invalid "}
    )
    reply = await client.receive_json()
    assert reply["result"]["invited"] is True
    invite = next(c for c in aioclient_mock.mock_calls[before:] if c[0] == "POST")
    assert invite[2] == {"contact": "new@example.invalid"}

    aioclient_mock.put(URL + API + "members", json={"members": [], "everyone": True})
    before = len(aioclient_mock.mock_calls)
    await client.send_json_auto_id(
        {"type": "narahem/show", "entry_id": entry.entry_id, "members": [], "everyone": True}
    )
    assert (await client.receive_json())["result"] == {"members": [], "everyone": True}
    sent = next(c for c in aioclient_mock.mock_calls[before:] if c[0] == "PUT")
    assert sent[2] == {"members": [], "everyone": True}

    aioclient_mock.post(URL + API + "places", status=201, json={"id": "p" * 32})
    aioclient_mock.post(URL + API + f"places/{'p' * 32}/delete", json={"id": "p" * 32})
    before = len(aioclient_mock.mock_calls)
    place = {"name": " Park ", "lat": "45.5", "lon": -122.6, "radius": 150}
    await client.send_json_auto_id(
        {"type": "narahem/save_place", "entry_id": entry.entry_id, **place}
    )
    assert (await client.receive_json())["result"] == {"id": "p" * 32}
    sent = next(c for c in aioclient_mock.mock_calls[before:] if c[0] == "POST")
    assert sent[2] == {"name": "Park", "lat": 45.5, "lon": -122.6, "radius": 150.0}
    await client.send_json_auto_id(
        {"type": "narahem/delete_place", "entry_id": entry.entry_id, "place_id": "p" * 32}
    )
    assert (await client.receive_json())["success"]

    aioclient_mock.post(URL + API + "settings/retention", json={"days": 7})
    await client.send_json_auto_id(
        {
            "type": "narahem/change_setting",
            "entry_id": entry.entry_id,
            "action": "retention",
            "payload": {"days": 7},
        }
    )
    assert (await client.receive_json())["result"] == {"days": 7}
    await client.send_json_auto_id(
        {"type": "narahem/change_setting", "entry_id": entry.entry_id, "action": "password"}
    )
    assert (await client.receive_json())["error"]["code"] == "invalid_format"

    await client.send_json_auto_id({"type": "narahem/household", "entry_id": "no-such-entry"})
    reply = await client.receive_json()
    assert reply["error"]["code"] == "not_found"


def test_the_add_ons_follow_the_release_version() -> None:
    version = (ROOT / "VERSION").read_text().strip()
    release = yaml.safe_load((ADDONS / "narahem/config.yaml").read_text())
    dev = yaml.safe_load((ADDONS / "narahem-dev/config.yaml").read_text())
    assert release["version"] == version
    assert dev["version"] == version + "-dev"


def test_the_dev_add_on_matches_the_release_add_on() -> None:
    release = yaml.safe_load((ADDONS / "narahem/config.yaml").read_text())
    dev = yaml.safe_load((ADDONS / "narahem-dev/config.yaml").read_text())
    own = {"name", "version", "slug", "description", "stage"}
    assert {k: v for k, v in dev.items() if k not in own} == {
        k: v for k, v in release.items() if k not in own
    }
    assert dev["stage"] == "experimental"
    for name in ("run.py", "translations/en.yaml", "icon.png"):
        assert (ADDONS / "narahem-dev" / name).read_bytes() == (
            ADDONS / "narahem" / name
        ).read_bytes(), name

    def build(folder):
        lines = (ADDONS / folder / "Dockerfile").read_text().splitlines()
        return [line for line in lines if not line.startswith(("#", "FROM "))], [
            line for line in lines if line.startswith("FROM ")
        ]

    assert build("narahem")[0] == build("narahem-dev")[0]
    assert build("narahem")[1] == ["FROM ghcr.io/robiem-llc/nara-hem:latest"]
    assert build("narahem-dev")[1] == ["FROM ghcr.io/robiem-llc/nara-hem:dev"]
