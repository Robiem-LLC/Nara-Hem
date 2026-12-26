"""Starts the Nära Hem server inside Home Assistant's add-on container.

Reads the options set on the add-on's Configuration tab from /data/options.json, keeps the
household's database and keys in /data (which Home Assistant backs up with the add-on), tells
Home Assistant where the server is so the integration only needs a key, then hands over to the
server image's own entrypoint, which drops root.
"""

import json
import os
import socket
import sys
import urllib.request
from pathlib import Path

OPTIONS = Path("/data/options.json")
PORT = 8080


def announce(host):
    """Tells Home Assistant the server's address on this machine. Failing only logs: the
    integration can still be added by hand.
    """
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        return
    body = json.dumps({"service": "narahem", "config": {"host": host, "port": PORT}}).encode()
    request = urllib.request.Request(
        "http://supervisor/discovery",
        data=body,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        urllib.request.urlopen(request, timeout=10).read()
    except OSError as error:
        print(f"Couldn't announce Nära Hem to Home Assistant: {error}", flush=True)


def main():
    """Sets the server's environment from the add-on's options and starts it."""
    options = json.loads(OPTIONS.read_text()) if OPTIONS.exists() else {}
    public_url = (options.get("public_url") or "").strip().rstrip("/")
    if not public_url:
        print(
            "Set public_url on the add-on's Configuration tab: the https:// address your "
            "household's phones use to reach this server.",
            flush=True,
        )
        sys.exit(1)
    host = socket.gethostname()
    os.environ.update(
        NARAHEM_PUBLIC_URL=public_url,
        NARAHEM_DATA_DIR="/data",
        DATABASE_URL="sqlite:////data/narahem.db",
        NARAHEM_INTERNAL_HOSTS=f"{host}:{PORT}",
        # Running inside Home Assistant means the integration is wanted.
        NARAHEM_ALLOW_HOME_ASSISTANT="true",
    )
    if options.get("google_maps_api_key"):
        os.environ["NARAHEM_GOOGLE_MAPS_API_KEY"] = options["google_maps_api_key"]
    announce(host)
    os.execv("/usr/local/bin/narahem-entrypoint", ["narahem-entrypoint", *sys.argv[1:]])


if __name__ == "__main__":
    main()
