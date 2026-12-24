"""TEMPORARY, for testing the add-on before a release: lays one commit's server code and web app
over the published server image, which doesn't have the Home Assistant API yet. Remove this file,
and its lines in the Dockerfile, before merging.

Usage: python overlay.py SOURCE_TARBALL_URL
"""

import io
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

PARTS = {
    "apps/webapp/backend/narahem/": Path("/app/narahem"),
    "apps/webapp/frontend/public/": Path("/app/static"),
}


def main():
    """Downloads the source and copies the server package and web app files into place."""
    with urllib.request.urlopen(sys.argv[1], timeout=120) as response:
        archive = tarfile.open(fileobj=io.BytesIO(response.read()), mode="r:gz")
    # Keep what only the published image has, like the push relay addresses, then replace the
    # rest of the server package.
    keep = {"relay-defaults.json"}
    kept = {
        name: (Path("/app/narahem") / name).read_bytes()
        for name in keep
        if (Path("/app/narahem") / name).exists()
    }
    shutil.rmtree("/app/narahem")
    for member in archive.getmembers():
        path = member.name.split("/", 1)[1] if "/" in member.name else ""
        for prefix, target in PARTS.items():
            if member.isfile() and path.startswith(prefix):
                destination = target / path[len(prefix) :]
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(archive.extractfile(member).read())
    for name, data in kept.items():
        (Path("/app/narahem") / name).write_bytes(data)
    print("Overlaid", sys.argv[1], "keeping", sorted(kept), flush=True)


if __name__ == "__main__":
    main()
