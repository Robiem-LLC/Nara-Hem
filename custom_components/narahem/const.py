"""Names and settings the Nära Hem integration shares between its files."""

from datetime import timedelta

DOMAIN = "narahem"
# The server's API for Home Assistant, under the household's address.
API = "/api/home-assistant/v1/"
# Keys the admin makes in Nära Hem's Admin settings start with this.
KEY_PREFIX = "nhha_"
CONF_KEY = "key"
SCAN_INTERVAL = timedelta(seconds=30)
# Fired on Home Assistant's event bus for every household alert, for automations.
ALERT_EVENT = "narahem_alert"
