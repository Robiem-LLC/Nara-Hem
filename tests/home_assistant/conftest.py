"""Shared fixtures: Home Assistant's test harness and a pretend Nära Hem household."""

import copy
import sys
from pathlib import Path

import pytest

# Home Assistant finds the integration in custom_components at the top of the repository.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

URL = "https://narahem.example.invalid"
KEY = "nhha_test-key"
HOUSEHOLD = {
    "household": {"id": "h" * 32, "name": "The Test Family", "address": URL},
    "key": {"id": "k" * 32, "name": "Home Assistant"},
    "places": [{"id": "home", "name": "Home", "lat": 45.5, "lon": -122.6, "radius": 80}],
    "members": [
        {
            "id": "a" * 32,
            "name": "Maya",
            "phone": {"platform": "android", "can_ring": True},
            "sharing": True,
            "location": {
                "lat": 45.5,
                "lon": -122.6,
                "accuracy": 8.0,
                "captured_at": 1798000000000,
                "speed_mps": 0,
                "battery": 81,
                "charging": False,
            },
            "place": {"id": "home", "name": "Home"},
            "still_since": 1797990000000,
            "driving": False,
            "last_trip": {
                "id": "t" * 32,
                "started_at": 1797980000000,
                "ended_at": 1797981000000,
                "distance_m": 12070.0,
                "max_speed_mps": 24.6,
                "start": "School",
                "end": "Home",
            },
        },
        {
            "id": "b" * 32,
            "name": "Leo",
            "phone": {"platform": "ios", "can_ring": False},
            "sharing": True,
            "location": {
                "lat": 45.52,
                "lon": -122.7,
                "accuracy": 12.0,
                "captured_at": 1798000000000,
                "speed_mps": 13.4,
                "battery": 40,
                "charging": True,
            },
            "place": None,
            "still_since": None,
            "driving": True,
            "last_trip": None,
        },
    ],
    "alerts": [],
}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Lets Home Assistant load custom_components/narahem in every test."""
    return


@pytest.fixture
def household():
    """Returns a fresh copy of the pretend household's answer."""
    return copy.deepcopy(HOUSEHOLD)
