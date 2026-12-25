"""Adding a household: its address and the access key the admin made in Admin settings."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_URL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.service_info.hassio import HassioServiceInfo

from .api import NaraHemApi, NaraHemAuthError, NaraHemError
from .const import CONF_KEY, DOMAIN, KEY_PREFIX


class NaraHemConfigFlow(ConfigFlow, domain=DOMAIN):
    """Asks for the address and key, checks them, and names the entry after the household."""

    VERSION = 1

    def __init__(self) -> None:
        """Starts with no address; the add-on can fill it in."""
        self._url: str | None = None

    async def _check(self, url: str, key: str) -> tuple[dict[str, Any] | None, dict[str, str]]:
        """Returns the household and no errors, or None and what went wrong."""
        if not key.startswith(KEY_PREFIX):
            return None, {CONF_KEY: "invalid_key"}
        api = NaraHemApi(async_get_clientsession(self.hass), url, key)
        try:
            return await api.household(), {}
        except NaraHemAuthError:
            return None, {CONF_KEY: "invalid_key"}
        except NaraHemError:
            return None, {"base": "cannot_connect"}

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Asks for the server's address and the key."""
        errors: dict[str, str] = {}
        if user_input is not None:
            url = user_input[CONF_URL].strip().rstrip("/")
            key = user_input[CONF_KEY].strip()
            household, errors = await self._check(url, key)
            if household:
                return await self._finish(household, url, key)
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema({vol.Required(CONF_URL): str, vol.Required(CONF_KEY): str}),
                user_input or {},
            ),
            errors=errors,
        )

    async def async_step_hassio(self, discovery_info: HassioServiceInfo) -> ConfigFlowResult:
        """The Nära Hem add-on announced itself: only the key is needed."""
        config = discovery_info.config
        self._url = f"http://{config['host']}:{config['port']}"
        self._async_abort_entries_match({CONF_URL: self._url})
        # One card per add-on, however often it announces itself, so a reinstall doesn't add a
        # second one but the dev add-on beside the release one gets its own. Ignoring the card
        # ignores that add-on. Added households have the household's ID instead.
        await self.async_set_unique_id(f"addon_{discovery_info.slug}")
        self._abort_if_unique_id_configured()
        return await self.async_step_hassio_confirm()

    async def async_step_hassio_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Asks for the key for the household the add-on runs."""
        errors: dict[str, str] = {}
        if user_input is not None:
            key = user_input[CONF_KEY].strip()
            household, errors = await self._check(self._url, key)
            if household:
                return await self._finish(household, self._url, key)
        return self.async_show_form(
            step_id="hassio_confirm",
            data_schema=vol.Schema({vol.Required(CONF_KEY): str}),
            errors=errors,
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """The key stopped working, for instance because it was revoked."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Asks for a new key for the same household."""
        errors: dict[str, str] = {}
        entry = self._get_reauth_entry()
        if user_input is not None:
            key = user_input[CONF_KEY].strip()
            household, errors = await self._check(entry.data[CONF_URL], key)
            if household:
                await self.async_set_unique_id(household["household"]["id"])
                self._abort_if_unique_id_mismatch(reason="wrong_household")
                return self.async_update_reload_and_abort(entry, data_updates={CONF_KEY: key})
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema({vol.Required(CONF_KEY): str}),
            description_placeholders={"url": entry.data[CONF_URL]},
            errors=errors,
        )

    async def _finish(self, household: dict[str, Any], url: str, key: str) -> ConfigFlowResult:
        """Adds the household once, named as it is in Nära Hem."""
        await self.async_set_unique_id(household["household"]["id"])
        self._abort_if_unique_id_configured(updates={CONF_URL: url, CONF_KEY: key})
        return self.async_create_entry(
            title=household["household"]["name"] or "Nära Hem",
            data={CONF_URL: url, CONF_KEY: key},
        )
