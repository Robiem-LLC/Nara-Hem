"""Names and settings the Nära Hem integration shares between its files."""

from datetime import timedelta

DOMAIN = "narahem"
API = "/api/home-assistant/v1/"
KEY_PREFIX = "nhha_"
CONF_KEY = "key"
SCAN_INTERVAL = timedelta(seconds=30)
ALERT_EVENT = "narahem_alert"
