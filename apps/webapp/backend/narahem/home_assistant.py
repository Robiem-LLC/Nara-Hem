"""Home Assistant: the household's members as Home Assistant entities.

The admin makes an access key in Admin settings and picks the members Home Assistant may see.
The Nära Hem integration for Home Assistant (custom_components/narahem at the top of the
repository) signs in with that key and asks /api/home-assistant/v1/household every 30 seconds.
It gets what the admin's browser sees of those members: where their phone is, the saved place
they're at, whether they're driving, their last trip, their battery and the household alerts
about them. It can also ring their phones, list their trips with routes and, if the admin ticks
"manage" on the key, invite, re-invite and revoke members and change who it sees, using the same
code as Admin settings. Revoking someone stops their phones at once; tidying the encryption list
afterwards still needs an admin's browser, since the server can't sign it.

Only a digest of each key is stored. Revoking a key, or the admin who made it no longer being
an active admin, ends it at once.

The Home Assistant add-on runs this server on the same machine as Home Assistant, which then
reaches it by the add-on's own host name rather than the public address. NARAHEM_INTERNAL_HOSTS
lists such names; they're accepted for /api/home-assistant/v1/ only.
"""

import base64
import binascii
import inspect
import json
import os
import secrets
import time
from typing import Annotated

from fastapi import BackgroundTasks, Body, Depends, HTTPException, Request, Response
from nacl.public import PublicKey, SealedBox
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from narahem import household_alerts, server_ring
from narahem.app import account_trusted, digest, trusted_accounts
from narahem.data_service import DAY, audit, canonical
from narahem.models import (
    Account,
    ClientDevice,
    EncryptedRecord,
    HomeAssistantKey,
    IndexedTrip,
    LatestState,
    ServerAlert,
    ServiceState,
    Settings,
)
from narahem.schemas import (
    HomeAssistantInviteInput,
    HomeAssistantKeyChange,
    HomeAssistantKeyInput,
    HomeAssistantMembersInput,
    HomeAssistantPlaceInput,
    RecordInput,
    RingInput,
)
from narahem.trip_processing import meters

PREFIX = "nhha_"
# Off unless the stack turns it on (the Home Assistant add-on does): without it there's no
# Home Assistant card in Admin settings and none of these routes exist.
ENVIRONMENT = "NARAHEM_ALLOW_HOME_ASSISTANT"
INTERNAL_HOSTS = "NARAHEM_INTERNAL_HOSTS"
API = "/api/home-assistant/v1/"
# A phone counts as driving while its latest fix is part of a trip and no older than this.
DRIVING_SECONDS = 600
PHOTO_TYPES = ("image/jpeg", "image/png", "image/webp")
# Trips Home Assistant may ask for at once, and the most points sent for each route.
# The enrollment service's device, which signs the places Home Assistant saves.
SERVICE_DEVICE = "0" * 32

# The Admin settings Home Assistant may change, by the name it uses: the web app's own route for
# each, so the checks are the same. The admin password and push setup stay in the web app.
SETTINGS = {
    "mail": ("PUT", "/api/mail"),
    "mail_test": ("POST", "/api/mail/test"),
    "texting": ("PUT", "/api/texting"),
    "texting_links": ("PUT", "/api/texting/links"),
    "texting_check": ("POST", "/api/texting/check"),
    "texting_test": ("POST", "/api/texting/test"),
    "retention": ("PUT", "/api/storage/retention"),
    "push_test": ("POST", "/api/push/test"),
}

TRIP_LIMIT = 200
ROUTE_POINTS = 300


def internal_hosts():
    """Returns the extra host names (with port, if any) Home Assistant may use for API."""
    return {h.strip().lower() for h in os.environ.get(INTERNAL_HOSTS, "").split(",") if h.strip()}


def enabled():
    """Returns True if the server was started with Home Assistant allowed, or runs as the
    Home Assistant add-on. The add-on's start script sets NARAHEM_INTERNAL_HOSTS, which only
    Home Assistant uses; Home Assistant can pair a new server image with an older start script,
    from before this setting, until it next reads the repository.
    """
    allowed = os.environ.get(ENVIRONMENT, "").strip().lower() in ("1", "true", "yes")
    return allowed or bool(internal_hosts())


def seal(public_key, data):
    """Encrypts data so only the holder of the base64 public key can open it."""
    return base64.b64encode(
        SealedBox(PublicKey(base64.b64decode(public_key))).encrypt(data)
    ).decode()


def photo_bytes(photo):
    """Returns (content type, bytes) from a profile photo's data URL, or None."""
    if not isinstance(photo, str) or not photo.startswith("data:"):
        return None
    header, _, data = photo.partition(",")
    kind = header[5:].split(";")[0]
    if kind not in PHOTO_TYPES or ";base64" not in header:
        return None
    try:
        return kind, base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        return None


def install(
    app,
    *,
    active_devices,
    admin,
    alert_memory,
    cipher,
    database,
    maps_key,
    member_name,
    places_manifest,
    server_places,
    store_command,
    trip_endpoint_labels,
    trip_processor,
):
    """Registers the Home Assistant routes: key management for the admin, and the API the
    integration uses.
    """

    def household(db):
        """Returns every active member with a name, as {account_id: name}."""
        accounts = db.scalars(
            select(Account)
            .where(Account.status == "active", trusted_accounts())
            .order_by(Account.username)
        )
        return {
            account.id: name
            for account in accounts
            if (name := member_name(db, account.id, fallback=None))
        }

    def describe(key, names):
        """Returns what the Admin settings card shows about a key."""
        return {
            "id": key.id,
            "name": key.name,
            "members": list(names)
            if key.everyone
            else [m for m in json.loads(key.members) if m in names],
            "everyone": key.everyone,
            "manage": key.manage,
            "created": key.created,
            "last_used": key.last_used,
        }

    def status(db):
        """Returns everything the Admin settings card shows."""
        names = household(db)
        keys = db.scalars(select(HomeAssistantKey).order_by(HomeAssistantKey.created))
        return {
            "address": app.state.public_url,
            "members": [{"id": k, "name": v} for k, v in names.items()],
            "keys": [describe(key, names) for key in keys],
        }

    def chosen(db, members):
        """Returns the requested members, raising a 422 for anyone not in the household."""
        names = household(db)
        if any(m not in names for m in members):
            raise HTTPException(422, "Choose members of this household")
        return sorted(set(members))

    @app.get("/api/home-assistant")
    def home_assistant_status(auth=Depends(admin), db: Session = Depends(database)):
        """Returns the household's members and the Home Assistant keys."""
        return status(db)

    @app.post("/api/home-assistant/keys")
    def home_assistant_create(
        body: HomeAssistantKeyInput, auth=Depends(admin), db: Session = Depends(database)
    ):
        """Makes a key and returns it once, with the card's new contents."""
        token = PREFIX + secrets.token_urlsafe(32)
        key = HomeAssistantKey(
            id=secrets.token_hex(16),
            account_id=auth[0].id,
            name=body.name.strip() or "Home Assistant",
            token=digest(token),
            members=json.dumps(chosen(db, body.members)),
            everyone=body.everyone,
            manage=body.manage,
            created=time.time(),
        )
        db.add(key)
        audit(db, "home_assistant.created", auth[0].id, key.id)
        db.commit()
        return dict(status(db), key=token, key_id=key.id)

    @app.put("/api/home-assistant/keys/{key_id}")
    def home_assistant_members(
        key_id: str,
        body: HomeAssistantKeyChange,
        auth=Depends(admin),
        db: Session = Depends(database),
    ):
        """Changes the members a key may see and whether it may manage members. Home Assistant
        notices within 30 seconds.
        """
        key = db.get(HomeAssistantKey, key_id)
        if not key:
            raise HTTPException(404, "That Home Assistant key no longer exists")
        key.members = json.dumps(chosen(db, body.members))
        key.everyone = body.everyone
        key.manage = body.manage
        audit(db, "home_assistant.members", auth[0].id, key.id)
        db.commit()
        return status(db)

    @app.post("/api/home-assistant/keys/{key_id}/revoke")
    def home_assistant_revoke(key_id: str, auth=Depends(admin), db: Session = Depends(database)):
        """Ends a key straight away."""
        key = db.get(HomeAssistantKey, key_id)
        if not key:
            raise HTTPException(404, "That Home Assistant key no longer exists")
        db.delete(key)
        audit(db, "home_assistant.revoked", auth[0].id, key_id)
        db.commit()
        return status(db)

    def key_for(request: Request, db: Session = Depends(database)):
        """Returns the key in the Authorization header, raising a 401 unless it is current and
        its admin still is one.
        """
        header = request.headers.get("authorization", "")
        if not header.startswith("Bearer " + PREFIX) or len(header) > 200:
            raise HTTPException(401, "Home Assistant key required")
        key = db.scalar(
            select(HomeAssistantKey).where(HomeAssistantKey.token == digest(header[7:]))
        )
        owner = db.get(Account, key.account_id) if key else None
        if not owner or owner.status != "active" or owner.role != "admin":
            raise HTTPException(401, "Home Assistant key not accepted")
        if time.time() - (key.last_used or 0) > 60:
            key.last_used = time.time()
            db.commit()
        return key

    def visible(db, key):
        """Returns the members a key may see now, as {account_id: name}."""
        names = household(db)
        if key.everyone:
            return names
        return {m: names[m] for m in json.loads(key.members) if m in names}

    def location(db, account_id):
        """Returns a member's phone and its latest shared location, decrypted: (None, None) when
        there is none, and (phone, None) when the phone isn't sharing.
        """
        state = db.get(LatestState, ("location", account_id))
        record = db.get(EncryptedRecord, state.record_id) if state else None
        sender = db.get(ClientDevice, record.device_id) if record else None
        if not sender or sender.status != "approved":
            return None, None
        if not sender.sharing:
            return sender, None
        try:
            return sender, trip_processor.open_record(json.loads(record.envelope)["body"])
        except (HTTPException, KeyError, ValueError):
            return sender, None

    def trips(db, account_id, since=0, limit=1, routes=False):
        """Returns a member's finished trips that ended after since (milliseconds), newest first,
        with where they started and ended and, if asked, each route (thinned out).
        """
        rows = list(
            db.scalars(
                select(IndexedTrip)
                .where(
                    IndexedTrip.account_id == account_id,
                    IndexedTrip.status.in_(("ready", "raw")),
                    IndexedTrip.encrypted_trip.is_not(None),
                    IndexedTrip.ended_at > since,
                )
                .order_by(IndexedTrip.ended_at.desc())
                .limit(limit)
            )
        )
        decrypted = [json.loads(cipher.decrypt(row.encrypted_trip.encode())) for row in rows]
        labels = trip_endpoint_labels(db, rows, decrypted) if rows else {}
        found = []
        for row, trip in zip(rows, decrypted):
            names = labels.get(row.event_id, {})
            item = {
                "id": row.event_id,
                "started_at": row.started_at,
                "ended_at": row.ended_at,
                "distance_m": trip.get("distance_m"),
                "max_speed_mps": trip.get("max_speed_mps"),
                "start": names.get("start_label"),
                "end": names.get("end_label"),
            }
            if routes:
                route = trip.get("route") or []
                thin = route[:: max(1, -(-len(route) // ROUTE_POINTS))]
                if route and thin[-1] != route[-1]:
                    thin.append(route[-1])
                item["route"] = thin
            found.append(item)
        return found

    def last_trip(db, account_id):
        """Returns a member's latest finished trip, or None."""
        latest = trips(db, account_id)
        return latest[0] if latest else None

    def member(db, account_id, name, places, now):
        """Returns everything Home Assistant shows about one member."""
        sender, payload = location(db, account_id)
        target, problem = server_ring.check(db, account_id)
        result = {
            "id": account_id,
            "name": name,
            "phone": None,
            "sharing": bool(sender and payload),
            "location": None,
            "place": None,
            "still_since": None,
            "driving": False,
            "last_trip": last_trip(db, account_id),
        }
        if target:
            platform = json.loads(target.registration).get("platform")
            result["phone"] = {"platform": platform, "can_ring": problem is None}
        if not payload:
            return result
        data = payload["data"]
        lat, lon = float(data["lat"]), float(data["lon"])
        accuracy = float(data.get("accuracy") or 25)
        place = household_alerts.match(lat, lon, places, accuracy)
        captured = int(payload["captured_at"])
        battery = data.get("battery_pct")
        result["location"] = {
            "lat": lat,
            "lon": lon,
            "accuracy": accuracy,
            "captured_at": captured,
            "speed_mps": data.get("speed_mps"),
            "battery": battery if type(battery) in (int, float) else None,
            "charging": data.get("charging") if isinstance(data.get("charging"), bool) else None,
        }
        result["place"] = {"id": place["id"], "name": place["name"]} if place else None
        result["still_since"] = alert_memory(db, sender.id)[1].get("still_since")
        result["driving"] = bool(data.get("trip_id")) and now - captured / 1000 < DRIVING_SECONDS
        return result

    def alerts(db, names):
        """Returns the household alerts of the last day about these members, oldest first."""
        rows = db.scalars(
            select(ServerAlert)
            .where(
                ServerAlert.ready.is_(True),
                ServerAlert.account_id.in_(list(names)),
                ServerAlert.created > time.time() - DAY,
            )
            .order_by(ServerAlert.captured_at)
        )
        found = []
        for row in rows:
            alert = json.loads(cipher.decrypt(row.payload.encode()))
            found.append(
                {
                    "id": row.id,
                    "member": row.account_id,
                    "kind": alert["kind"],
                    "place": alert.get("place"),
                    "at": row.captured_at,
                    "distance_m": alert.get("distance_m"),
                    "max_speed_mps": alert.get("max_speed_mps"),
                    "text": household_alerts.render(names[row.account_id], alert),
                }
            )
        return found

    @app.get(API + "household")
    def home_assistant_household(key=Depends(key_for), db: Session = Depends(database)):
        """Returns the household, its saved places, the members this key may see and their
        recent alerts.
        """
        names, now = visible(db, key), time.time()
        places = server_places(db)
        return {
            "household": {
                "id": db.get(ServiceState, 1).household_id,
                "name": db.get(Settings, 1).household,
                "address": app.state.public_url,
            },
            "key": {"id": key.id, "name": key.name, "manage": key.manage},
            "places": [{k: p[k] for k in ("id", "name", "lat", "lon", "radius")} for p in places],
            "members": [member(db, a, n, places, now) for a, n in names.items()],
            "alerts": alerts(db, names),
        }

    @app.get(API + "maps")
    def home_assistant_maps(key=Depends(key_for)):
        """Returns the map the web app uses, so Home Assistant's page shows the same one: Google
        Maps with the server's browser key, or OpenStreetMap without one.
        """
        return {"provider": "google" if maps_key else "openstreetmap", "api_key": maps_key}

    @app.get(API + "members/{account_id}/photo")
    def home_assistant_photo(
        account_id: str, key=Depends(key_for), db: Session = Depends(database)
    ):
        """Returns a member's profile photo."""
        if account_id not in visible(db, key):
            raise HTTPException(404, "No such member")
        profile = db.get(LatestState, ("profile", account_id))
        record = db.get(EncryptedRecord, profile.record_id) if profile else None
        body = json.loads(record.envelope)["body"] if record else {}
        photo = None
        if body.get("server_box"):
            try:
                photo = photo_bytes(trip_processor.open_record(body)["data"].get("photo"))
            except HTTPException:
                photo = None
        if not photo:
            raise HTTPException(404, "No photo")
        return Response(photo[1], media_type=photo[0])

    @app.post(API + "members/{account_id}/ring")
    def home_assistant_ring(
        account_id: str,
        body: RingInput,
        background_tasks: BackgroundTasks,
        key=Depends(key_for),
        db: Session = Depends(database),
    ):
        """Rings a member's phone for up to 2 minutes."""
        names = visible(db, key)
        if account_id not in names:
            raise HTTPException(404, "No such member")
        problem = server_ring.ring(
            app, db, account_id, key.account_id, store_command, background_tasks
        )
        if problem:
            raise HTTPException(
                409,
                {
                    "no_phone": f"{names[account_id]} doesn't have a phone set up",
                    "turned_off": f"{names[account_id]}'s phone has Find my phone turned off",
                    "not_set_up": "Phone enrollment isn't set up on this server yet",
                }[problem],
            )
        audit(db, "home_assistant.ring", key.account_id, account_id)
        db.commit()
        return {"status": "ringing"}

    @app.get(API + "members/{account_id}/trips")
    def home_assistant_trips(
        account_id: str,
        days: int = 7,
        key=Depends(key_for),
        db: Session = Depends(database),
    ):
        """Returns a member's trips of the last days (up to the server's retention), newest
        first, with their routes.
        """
        if account_id not in visible(db, key):
            raise HTTPException(404, "No such member")
        retention = db.get(ServiceState, 1).retention_days
        days = max(1, min(days, retention))
        since = int((time.time() - days * DAY) * 1000)
        return {
            "days": days,
            "trips": trips(db, account_id, since, limit=TRIP_LIMIT, routes=True),
        }

    def manager(key=Depends(key_for)):
        """Returns the key, raising a 403 unless the admin let it manage the household."""
        if not key.manage:
            raise HTTPException(
                403,
                "This key can't manage the household. In Nära Hem's Admin settings, tick "
                '"Can manage members, places and settings" on the key.',
            )
        return key

    def save_place(db, key, place_id, data, operation="upsert"):
        """Saves a place as a record signed by the server's enrollment service, encrypted for
        every device like the web app's, and checked by the same code as theirs. Phones and the
        web app read places from the server's copy, so they show it like any other.
        """
        service = db.get(ClientDevice, SERVICE_DEVICE)
        if service is None or service.status != "approved":
            raise HTTPException(
                409,
                "Open Nära Hem in the administrator's browser once, so the server can save places.",
            )
        state = db.get(ServiceState, 1)
        latest = db.get(LatestState, ("place", place_id))
        token, _ = places_manifest(db)
        body = {
            "domain": "narahem.record.v1",
            "household": state.household_id,
            "revision": state.revision,
            "id": secrets.token_hex(16),
            "sender": service.id,
            "sequence": service.last_sequence + 1,
            "kind": "place",
            "entity_id": place_id,
            "operation": operation,
            "replaces": latest.record_id if latest else None,
            "captured_at": int(time.time() * 1000),
        }
        sealed = canonical(dict(body, domain="narahem.payload.v1", data=data))
        body["recipients"] = [
            {
                "device_id": device.id,
                "box": seal(device.box_key, sealed),
            }
            for device in active_devices(db)
        ]
        body["server_box"] = seal(trip_processor.public_key, sealed)
        signature = app.state.enrollment_signer.sign(canonical(body)).signature
        record = RecordInput.model_validate(
            {"body": body, "signature": base64.b64encode(signature).decode()}
        )
        app.state.accept_record(db, service, record, token)
        audit(db, f"home_assistant.place_{operation}", key.account_id, place_id)
        db.commit()

    def overlapping(db, place_id, body):
        """Returns the name of another place whose area overlaps this one, or None."""
        for other in server_places(db):
            if other["id"] != place_id and meters(other, body.model_dump()) < (
                body.radius + other["radius"]
            ):
                return other["name"]
        return None

    @app.post(API + "places", status_code=201)
    def home_assistant_add_place(
        body: HomeAssistantPlaceInput, key=Depends(manager), db: Session = Depends(database)
    ):
        """Adds a saved place."""
        place_id = secrets.token_hex(16)
        if other := overlapping(db, place_id, body):
            raise HTTPException(409, f"This area overlaps {other}. Move it or make it smaller.")
        save_place(db, key, place_id, body.model_dump())
        return {"id": place_id}

    @app.put(API + "places/{place_id}")
    def home_assistant_change_place(
        place_id: str,
        body: HomeAssistantPlaceInput,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Changes a saved place's name, center or radius, keeping its alert settings."""
        current = next((p for p in server_places(db) if p["id"] == place_id), None)
        if current is None:
            raise HTTPException(404, "That place doesn't exist any more")
        if other := overlapping(db, place_id, body):
            raise HTTPException(409, f"This area overlaps {other}. Move it or make it smaller.")
        latest = db.get(LatestState, ("place", place_id))
        record = db.get(EncryptedRecord, latest.record_id)
        data = trip_processor.open_record(json.loads(record.envelope)["body"])["data"]
        save_place(db, key, place_id, {**data, **body.model_dump()})
        return {"id": place_id}

    @app.post(API + "places/{place_id}/delete")
    def home_assistant_delete_place(
        place_id: str, body: RingInput, key=Depends(manager), db: Session = Depends(database)
    ):
        """Deletes a saved place."""
        if not any(p["id"] == place_id for p in server_places(db)):
            raise HTTPException(404, "That place doesn't exist any more")
        save_place(db, key, place_id, {}, "delete")
        return {"id": place_id}

    def as_admin(method, path, key, db, request=None, payload=None):
        """Calls one of the web app's admin routes as the key's admin, with the same checks."""
        route = next(
            r
            for r in app.routes
            if getattr(r, "path", None) == path and method in getattr(r, "methods", ())
        )
        arguments = {}
        for name, parameter in inspect.signature(route.endpoint).parameters.items():
            if name == "auth":
                arguments[name] = (db.get(Account, key.account_id), None)
            elif name == "db":
                arguments[name] = db
            elif name == "request":
                arguments[name] = request
            elif name == "body":
                try:
                    arguments[name] = parameter.annotation.model_validate(payload or {})
                except ValidationError as error:
                    raise HTTPException(422, error.errors()[0]["msg"]) from error
        return route.endpoint(**arguments)

    @app.get(API + "settings")
    def home_assistant_settings(key=Depends(manager), db: Session = Depends(database)):
        """Returns email, text message, storage and push settings, without passwords or keys."""
        devices = as_admin("GET", "/api/push/status", key, db)["devices"]
        overview = as_admin("GET", "/api/admin", key, db)
        return {
            "mail": {
                **as_admin("GET", "/api/mail", key, db),
                "tested": overview["mail_tested"],
                "pending": overview["pending_mail"],
            },
            "texting": as_admin("GET", "/api/texting", key, db),
            "storage": as_admin("GET", "/api/storage", key, db),
            "push": {
                "relays": as_admin("GET", "/api/push/relays", key, db)["relays"],
                "devices": len(devices),
                "registered": sum(1 for d in devices if d["registered"]),
            },
        }

    @app.post(API + "settings/{action}")
    def home_assistant_change_setting(
        action: str,
        request: Request,
        payload: Annotated[dict | None, Body()] = None,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Changes or tests one setting, as the web app's Admin settings would."""
        if action not in SETTINGS:
            raise HTTPException(404, "Home Assistant can't change that setting")
        method, path = SETTINGS[action]
        result = as_admin(method, path, key, db, request, payload)
        audit(db, f"home_assistant.settings.{action}", key.account_id)
        db.commit()
        return result

    @app.get(API + "accounts")
    def home_assistant_accounts(key=Depends(manager), db: Session = Depends(database)):
        """Returns everyone in the household for Home Assistant's member list: invited, active
        and revoked, with their phones and whether this key shows them.
        """
        # Invited people are on the list before they join; everyone covers them too.
        shown = set(json.loads(key.members))
        found = []
        for account in db.scalars(select(Account).order_by(Account.role, Account.username)):
            phones = [
                {
                    "platform": json.loads(d.registration).get("platform"),
                    "status": d.status,
                    "seen": d.seen or None,
                }
                for d in db.scalars(
                    select(ClientDevice).where(ClientDevice.account_id == account.id)
                )
                if json.loads(d.registration).get("platform") in ("ios", "android")
            ]
            found.append(
                {
                    "id": account.id,
                    "name": member_name(db, account.id, fallback=None),
                    "email": account.email,
                    "phone": account.phone,
                    "role": account.role,
                    "status": account.status,
                    "confirmed": account_trusted(account, db),
                    "phones": phones,
                    "shown": key.everyone or account.id in shown,
                }
            )
        return {"accounts": found, "everyone": key.everyone}

    @app.put(API + "members")
    def home_assistant_show(
        body: HomeAssistantMembersInput,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Changes who this key shows in Home Assistant, or makes it show everyone."""
        key.members = json.dumps(chosen(db, body.members))
        key.everyone = body.everyone
        audit(db, "home_assistant.members", key.account_id, key.id)
        db.commit()
        return {"members": json.loads(key.members), "everyone": key.everyone}

    @app.post(API + "invitations", status_code=201)
    def home_assistant_invite(
        body: HomeAssistantInviteInput,
        request: Request,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Invites someone by email or phone number, as Admin settings does, and shows them in
        Home Assistant once they've joined.
        """
        result = app.state.invite_contact(db, request, body.contact)
        key.members = json.dumps(sorted({*json.loads(key.members), result["account_id"]}))
        audit(db, "home_assistant.invited", key.account_id, result["account_id"])
        db.commit()
        return result

    @app.post(API + "accounts/{account_id}/invitation", status_code=202)
    def home_assistant_resend(
        account_id: str,
        body: RingInput,
        request: Request,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Sends a pending member their invitation again."""
        return app.state.resend_invitation(db, request, account_id)

    @app.post(API + "accounts/{account_id}/revoke")
    def home_assistant_revoke_member(
        account_id: str,
        body: RingInput,
        key=Depends(manager),
        db: Session = Depends(database),
    ):
        """Revokes a member: their sign-in and phones stop at once."""
        audit(db, "home_assistant.revoked_member", key.account_id, account_id)
        return app.state.revoke_account(db, account_id, key.account_id)
