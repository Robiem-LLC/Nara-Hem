import json
import os
import secrets
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from narahem import demo_family, home_assistant
from narahem.models import (
    Account,
    ClientDevice,
    EncryptedRecord,
    FindPhoneCommand,
    HomeAssistantKey,
    ServerAlert,
)
from tests import test_demo_family, test_relay, test_setup


@patch.dict(os.environ, test_demo_family.REVIEW)
@patch.object(demo_family.httpx, "get", test_demo_family.offline)
@patch.object(home_assistant.household_alerts, "lookup_address", lambda *a: None)
class HomeAssistantTests(unittest.TestCase):
    """The admin makes a key for chosen members; Home Assistant reads them and rings phones."""

    start = test_relay.RelayTests.start
    tearDown = test_relay.RelayTests.tearDown
    setup_owner = test_relay.RelayTests.setup_owner
    login = test_relay.RelayTests.login
    configure = test_relay.RelayTests.configure
    register = test_relay.RelayTests.register
    identity = test_relay.RelayTests.identity
    call = test_relay.RelayTests.call
    roster = test_relay.RelayTests.roster
    bootstrap = test_relay.RelayTests.bootstrap
    family = test_demo_family.DemoFamilyTests.family

    def setUp(self):
        """Starts a server with Home Assistant allowed, as the add-on and opted-in stacks do."""
        with patch.dict(os.environ, {home_assistant.ENVIRONMENT: "true"}):
            test_relay.RelayTests.setUp(self)

    def move_in(self):
        """Moves the demo family in and returns it with the household's {name: account_id}."""
        owner = self.bootstrap()
        service = self.client.post("/api/enrollment/signer", json={}).json()
        self.call(owner, "POST", "/api/roster", self.roster(owner, [owner, service]))
        family = self.family()
        family.start()
        members = self.client.get("/api/home-assistant").json()["members"]
        return family, {m["name"]: m["id"] for m in members}

    def make_key(self, members, name="Home Assistant", manage=False):
        """Makes a key for the members and returns it."""
        reply = self.client.post(
            "/api/home-assistant/keys", json={"name": name, "members": members, "manage": manage}
        )
        self.assertEqual(reply.status_code, 200, reply.text)
        return reply.json()["key"]

    def assistant(self, key, host=None):
        """Returns a client that calls like the integration: a bearer key and no Origin."""
        client = TestClient(self.app, base_url=f"http://{host}" if host else test_setup.PUBLIC)
        client.headers["Authorization"] = "Bearer " + key
        return client

    def test_a_key_for_everyone_sees_people_who_join_later(self):
        _, names = self.move_in()
        made = self.client.post(
            "/api/home-assistant/keys", json={"members": [], "everyone": True, "manage": True}
        )
        self.assertEqual(made.status_code, 200, made.text)
        key = made.json()["key"]
        listed = next(k for k in made.json()["keys"] if k["id"] == made.json()["key_id"])
        self.assertEqual(listed["name"], "Home Assistant")
        self.assertTrue(listed["everyone"])
        self.assertEqual(set(listed["members"]), set(names.values()))
        assistant = self.assistant(key)
        seen = {
            m["name"] for m in assistant.get("/api/home-assistant/v1/household").json()["members"]
        }
        self.assertEqual(seen, set(names))

        # The key keeps no list of members, so whoever is in the household is who it sees,
        # people who join later included.
        with Session(self.app.state.engine) as db:
            stored = db.get(HomeAssistantKey, made.json()["key_id"])
            self.assertEqual((stored.members, stored.everyone), ("[]", True))
        accounts = assistant.get("/api/home-assistant/v1/accounts").json()
        self.assertTrue(accounts["everyone"])
        self.assertTrue(all(a["shown"] for a in accounts["accounts"] if a["id"] in names.values()))

        # Home Assistant can go back to chosen members.
        chosen = assistant.put(
            "/api/home-assistant/v1/members", json={"members": [names["Maya"]], "everyone": False}
        )
        self.assertEqual(chosen.json(), {"members": [names["Maya"]], "everyone": False})
        seen = {
            m["name"] for m in assistant.get("/api/home-assistant/v1/household").json()["members"]
        }
        self.assertEqual(seen, {"Maya"})

    def test_without_the_setting_there_is_no_home_assistant(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        with patch.dict(os.environ, {home_assistant.ENVIRONMENT: ""}):
            self.app = test_setup.create_app(
                self.db_url, self.path, test_setup.PUBLIC, mail_worker=False
            )
        with TestClient(self.app, base_url=test_setup.PUBLIC) as client:
            client.cookies.update(self.client.cookies)
            client.headers.update(self.client.headers)
            self.assertEqual(client.get("/api/home-assistant").status_code, 404)
            self.assertEqual(client.get("/api/admin").status_code, 200)
        with self.assistant(key) as assistant:
            self.assertEqual(assistant.get("/api/home-assistant/v1/household").status_code, 404)
        self.assertFalse(home_assistant.enabled())
        with patch.dict(os.environ, {home_assistant.ENVIRONMENT: " Yes "}):
            self.assertTrue(home_assistant.enabled())
        # The add-on, even with a start script from before the setting existed.
        with patch.dict(
            os.environ,
            {home_assistant.ENVIRONMENT: "", home_assistant.INTERNAL_HOSTS: "narahem-addon:8080"},
        ):
            self.assertTrue(home_assistant.enabled())

    def test_home_assistant_sees_only_the_chosen_members(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        self.assertTrue(key.startswith(home_assistant.PREFIX))
        card = self.client.get("/api/home-assistant").json()
        self.assertEqual(card["keys"][0]["members"], [names["Maya"]])
        self.assertNotIn("key", card, "a key is only shown when it is made")

        reply = self.assistant(key).get("/api/home-assistant/v1/household")
        self.assertEqual(reply.status_code, 200, reply.text)
        data = reply.json()
        self.assertEqual(data["household"]["name"], "Test household")
        self.assertEqual([m["name"] for m in data["members"]], ["Maya"])
        maya = data["members"][0]
        self.assertTrue(maya["sharing"])
        self.assertEqual(maya["place"]["name"], "Laurelhurst Park")
        self.assertIsInstance(maya["location"]["lat"], float)
        self.assertEqual(maya["phone"], {"platform": "android", "can_ring": False})
        self.assertIn("Home", [p["name"] for p in data["places"]])

        photo = self.assistant(key).get(f"/api/home-assistant/v1/members/{names['Maya']}/photo")
        self.assertEqual(photo.status_code, 200)
        self.assertEqual(photo.headers["content-type"], "image/jpeg")
        other = names[next(n for n in names if n not in ("Maya",))]
        hidden = self.assistant(key).get(f"/api/home-assistant/v1/members/{other}/photo")
        self.assertEqual(hidden.status_code, 404)

        everyone = self.client.put(
            f"/api/home-assistant/keys/{card['keys'][0]['id']}",
            json={"members": list(names.values())},
        )
        self.assertEqual(everyone.status_code, 200, everyone.text)
        data = self.assistant(key).get("/api/home-assistant/v1/household").json()
        self.assertEqual(len(data["members"]), len(names))

    def test_keys_are_checked_and_revocable(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        api = "/api/home-assistant/v1/household"
        self.assertEqual(self.assistant("nhha_wrong").get(api).status_code, 401)
        self.assertEqual(self.client.get(api).status_code, 401, "a browser session isn't a key")
        unknown = self.client.post(
            "/api/home-assistant/keys", json={"name": "Spare", "members": ["f" * 32]}
        )
        self.assertEqual(unknown.status_code, 422)

        key_id = self.client.get("/api/home-assistant").json()["keys"][0]["id"]
        revoked = self.client.post(f"/api/home-assistant/keys/{key_id}/revoke", json={})
        self.assertEqual(revoked.status_code, 200)
        self.assertEqual(revoked.json()["keys"], [])
        self.assertEqual(self.assistant(key).get(api).status_code, 401)

    def test_a_key_ends_when_its_admin_stops_being_one(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        with Session(self.app.state.engine) as db:
            db.scalar(select(Account).where(Account.email == test_setup.OWNER)).role = "member"
            db.commit()
        reply = self.assistant(key).get("/api/home-assistant/v1/household")
        self.assertEqual(reply.status_code, 401)

    def test_home_assistant_rings_a_phone(self):
        family, names = self.move_in()
        key = self.make_key([names["Maya"]])
        ring = f"/api/home-assistant/v1/members/{names['Maya']}/ring"
        refused = self.assistant(key).post(ring, json={})
        self.assertEqual(refused.status_code, 409)
        self.assertIn("Find my phone turned off", refused.json()["detail"])
        family.phones["Maya"].device.put(
            "/api/find-phone/capability", json={"enabled": True, "platform": "android"}
        ).raise_for_status()
        reply = self.assistant(key).post(ring, json={})
        self.assertEqual(reply.status_code, 200, reply.text)
        with Session(self.app.state.engine) as db:
            command = db.scalar(select(FindPhoneCommand))
            self.assertEqual(json.loads(command.envelope)["body"]["action"], "ring")
        data = self.assistant(key).get("/api/home-assistant/v1/household").json()
        self.assertTrue(data["members"][0]["phone"]["can_ring"])

    def test_home_assistant_gets_the_household_alerts(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        cipher = self.app.state.cipher
        with Session(self.app.state.engine) as db:
            for account, alert in (
                (names["Maya"], {"kind": "left", "place": "Home"}),
                (names["Alex"], {"kind": "left", "place": "Work"}),
            ):
                db.add(
                    ServerAlert(
                        id=secrets.token_hex(16),
                        account_id=account,
                        device_id="d" * 32,
                        captured_at=int(time.time() * 1000),
                        created=time.time(),
                        ready=True,
                        attempts=0,
                        payload=cipher.encrypt(json.dumps(alert).encode()).decode(),
                    )
                )
            db.commit()
        alerts = self.assistant(key).get("/api/home-assistant/v1/household").json()["alerts"]
        self.assertEqual([a["text"] for a in alerts], ["Maya left Home"])

    def test_home_assistant_lists_trips_with_routes(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        reply = self.assistant(key).get(f"/api/home-assistant/v1/members/{names['Maya']}/trips")
        self.assertEqual(reply.status_code, 200, reply.text)
        trips = reply.json()["trips"]
        self.assertTrue(trips, "the demo family's trips from today")
        self.assertGreater(len(trips[0]["route"]), 1)
        self.assertGreater(trips[0]["distance_m"], 0)
        self.assertEqual(trips, sorted(trips, key=lambda t: -t["ended_at"]))
        hidden = self.assistant(key).get(f"/api/home-assistant/v1/members/{names['Leo']}/trips")
        self.assertEqual(hidden.status_code, 404)

    def test_only_a_managing_key_invites_and_revokes(self):
        _, names = self.move_in()
        reader = self.make_key([names["Maya"]], name="Reader")
        refused = self.assistant(reader).get("/api/home-assistant/v1/accounts")
        self.assertEqual(refused.status_code, 403)
        self.assertIn("manage members, places and settings", refused.json()["detail"])
        invite = self.assistant(reader).post(
            "/api/home-assistant/v1/invitations", json={"contact": "new@example.invalid"}
        )
        self.assertEqual(invite.status_code, 403)

        manager = self.make_key([names["Maya"]], name="Manager", manage=True)
        api = self.assistant(manager)
        listed = {
            a["name"]: a for a in api.get("/api/home-assistant/v1/accounts").json()["accounts"]
        }
        self.assertTrue(listed["Maya"]["shown"])
        self.assertFalse(listed["Leo"]["shown"])
        self.assertEqual(listed["Maya"]["phones"][0]["platform"], "android")

        shown = api.put("/api/home-assistant/v1/members", json={"members": [names["Leo"]]})
        self.assertEqual(shown.json()["members"], [names["Leo"]])
        data = api.get("/api/home-assistant/v1/household").json()
        self.assertEqual([m["name"] for m in data["members"]], ["Leo"])
        self.assertTrue(data["key"]["manage"])

        invited = api.post(
            "/api/home-assistant/v1/invitations", json={"contact": "new@example.invalid"}
        )
        self.assertEqual(invited.status_code, 201, invited.text)
        self.assertIn("new@example.invalid", self.messages[-1][1])
        new_id = invited.json()["account_id"]
        accounts = {
            a["id"]: a for a in api.get("/api/home-assistant/v1/accounts").json()["accounts"]
        }
        self.assertEqual(accounts[new_id]["status"], "pending")
        self.assertTrue(accounts[new_id]["shown"], "shown once they join")
        again = api.post(f"/api/home-assistant/v1/accounts/{new_id}/invitation", json={})
        self.assertEqual(again.status_code, 202, again.text)
        twice = api.post(
            "/api/home-assistant/v1/invitations", json={"contact": "new@example.invalid"}
        )
        self.assertEqual(twice.status_code, 409)

        revoked = api.post(f"/api/home-assistant/v1/accounts/{names['Leo']}/revoke", json={})
        self.assertEqual(revoked.status_code, 200, revoked.text)
        data = api.get("/api/home-assistant/v1/household").json()
        self.assertEqual(data["members"], [], "Leo is gone at once")
        owner = next(a for a in accounts.values() if a["role"] == "admin")
        refused = api.post(f"/api/home-assistant/v1/accounts/{owner['id']}/revoke", json={})
        self.assertEqual(refused.status_code, 409)

    def test_a_managing_key_adds_changes_and_deletes_places(self):
        family, names = self.move_in()
        viewer = self.assistant(self.make_key([names["Maya"]]))
        park = {"name": "Park", "lat": 45.53, "lon": -122.65, "radius": 120}
        refused = viewer.post("/api/home-assistant/v1/places", json=park)
        self.assertEqual(refused.status_code, 403)
        self.assertIn("manage members, places and settings", refused.json()["detail"])

        manager = self.assistant(self.make_key([names["Maya"]], "Manager", manage=True))
        before = {
            p["name"] for p in manager.get("/api/home-assistant/v1/household").json()["places"]
        }
        added = manager.post("/api/home-assistant/v1/places", json=park)
        self.assertEqual(added.status_code, 201, added.text)
        place_id = added.json()["id"]
        places = manager.get("/api/home-assistant/v1/household").json()["places"]
        self.assertEqual({p["name"] for p in places}, before | {"Park"})

        # Saved like a browser's place: signed by a household device and readable by phones.
        with Session(self.app.state.engine) as db:
            record = db.scalars(
                select(EncryptedRecord)
                .where(EncryptedRecord.entity_id == place_id)
                .order_by(EncryptedRecord.received_at.desc())
            ).first()
            body = json.loads(record.envelope)["body"]
            phones = {
                d.id
                for d in db.scalars(select(ClientDevice).where(ClientDevice.status == "approved"))
            }
        self.assertEqual(body["sender"], home_assistant.SERVICE_DEVICE)
        self.assertEqual({r["device_id"] for r in body["recipients"]}, phones)

        overlap = dict(park, name="Overlap", lat=45.5301)
        clash = manager.post("/api/home-assistant/v1/places", json=overlap)
        self.assertEqual(clash.status_code, 409)
        self.assertIn("overlaps Park", clash.json()["detail"])

        renamed = manager.put(
            f"/api/home-assistant/v1/places/{place_id}",
            json=dict(park, name="Big park", radius=200),
        )
        self.assertEqual(renamed.status_code, 200, renamed.text)
        places = manager.get("/api/home-assistant/v1/household").json()["places"]
        place = next(p for p in places if p["id"] == place_id)
        self.assertEqual((place["name"], place["radius"]), ("Big park", 200))

        gone = manager.post(f"/api/home-assistant/v1/places/{place_id}/delete", json={})
        self.assertEqual(gone.status_code, 200, gone.text)
        places = manager.get("/api/home-assistant/v1/household").json()["places"]
        self.assertEqual({p["name"] for p in places}, before)
        self.assertEqual(
            manager.post(f"/api/home-assistant/v1/places/{place_id}/delete", json={}).status_code,
            404,
        )

    def test_a_managing_key_changes_the_main_admin_settings(self):
        _, names = self.move_in()
        viewer = self.assistant(self.make_key([names["Maya"]]))
        self.assertEqual(viewer.get("/api/home-assistant/v1/settings").status_code, 403)
        manager = self.assistant(self.make_key([names["Maya"]], "Manager", manage=True))
        settings = manager.get("/api/home-assistant/v1/settings").json()
        self.assertEqual(set(settings), {"mail", "texting", "storage", "push"})
        self.assertNotIn("password", settings["mail"])
        self.assertEqual(settings["storage"]["retention_days"], 14)

        mail = {
            "host": "smtp.example.invalid",
            "port": 587,
            "mode": "starttls",
            "username": "sender@example.invalid",
            "password": "synthetic-password",
            "sender": "sender@example.invalid",
        }
        saved = manager.post("/api/home-assistant/v1/settings/mail", json=mail)
        self.assertEqual(saved.json(), {"saved": True})
        again = manager.get("/api/home-assistant/v1/settings").json()["mail"]
        self.assertEqual(again["host"], "smtp.example.invalid")
        self.assertNotIn("password", again)

        kept = manager.post("/api/home-assistant/v1/settings/retention", json={"days": 7})
        self.assertEqual(kept.json(), {"days": 7})
        storage = manager.get("/api/home-assistant/v1/settings").json()["storage"]
        self.assertEqual(storage["retention_days"], 7)

        wrong = manager.post("/api/home-assistant/v1/settings/retention", json={"days": 99})
        self.assertEqual(wrong.status_code, 422)
        self.assertEqual(
            manager.post("/api/home-assistant/v1/settings/password", json={}).status_code, 404
        )

    def test_home_assistant_gets_the_same_map_as_the_web_app(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        maps = self.assistant(key).get("/api/home-assistant/v1/maps")
        self.assertEqual(maps.json(), {"provider": "openstreetmap", "api_key": ""})
        self.assertEqual(maps.headers["cache-control"], "no-store")
        self.assertEqual(self.client.get("/api/home-assistant/v1/maps").status_code, 401)
        with patch.dict(
            os.environ,
            {"NARAHEM_GOOGLE_MAPS_API_KEY": "synthetic-maps-key", home_assistant.ENVIRONMENT: "1"},
        ):
            self.app = test_setup.create_app(
                self.db_url, self.path, test_setup.PUBLIC, mail_worker=False
            )
        with self.assistant(key) as client:
            self.assertEqual(
                client.get("/api/home-assistant/v1/maps").json(),
                {"provider": "google", "api_key": "synthetic-maps-key"},
            )

    def test_the_add_on_host_name_works_for_home_assistant_only(self):
        _, names = self.move_in()
        key = self.make_key([names["Maya"]])
        with patch.dict(os.environ, {home_assistant.INTERNAL_HOSTS: "narahem-addon:8080"}):
            inside = self.assistant(key, "narahem-addon:8080")
            self.assertEqual(inside.get("/api/home-assistant/v1/household").status_code, 200)
            self.assertEqual(inside.get("/api/admin").status_code, 400)
        outside = self.assistant(key, "narahem-addon:8080")
        self.assertEqual(outside.get("/api/home-assistant/v1/household").status_code, 400)


class PhotoTests(unittest.TestCase):
    def test_only_image_data_urls_are_photos(self):
        self.assertEqual(
            home_assistant.photo_bytes("data:image/png;base64,iVBORw==")[0], "image/png"
        )
        self.assertIsNone(home_assistant.photo_bytes("data:text/html;base64,PGI+"))
        self.assertIsNone(home_assistant.photo_bytes("data:image/png;base64,***"))
        self.assertIsNone(home_assistant.photo_bytes("https://example.invalid/a.png"))
        self.assertIsNone(home_assistant.photo_bytes(None))


if __name__ == "__main__":
    unittest.main()
