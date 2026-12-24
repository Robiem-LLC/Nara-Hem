"""Ringing a member's phone on behalf of the server, for Alexa and Home Assistant.

The command is signed with the server's enrollment key, which the phones already accept from
the admin, and stored like a ring from the admin's own phone.
"""

import base64
import json
import secrets
import time

from sqlalchemy import select

from narahem.data_service import canonical
from narahem.models import ClientDevice, FindPhoneCapability, ServiceState
from narahem.schemas import FindCommandInput

SERVICE_ID = "0" * 32


def phone(db, account_id):
    """Returns a member's first approved phone, or None."""
    return next(
        (
            device
            for device in db.scalars(
                select(ClientDevice)
                .where(ClientDevice.account_id == account_id, ClientDevice.status == "approved")
                .order_by(ClientDevice.created)
            )
            if json.loads(device.registration).get("platform") in ("ios", "android")
        ),
        None,
    )


def check(db, account_id):
    """Returns (phone, problem). problem is "no_phone", "turned_off" or "not_set_up" when the
    phone can't be rung, otherwise None.
    """
    target = phone(db, account_id)
    if not target:
        return None, "no_phone"
    capability = db.get(FindPhoneCapability, target.id)
    if not capability or not capability.enabled:
        return target, "turned_off"
    service = db.get(ClientDevice, SERVICE_ID)
    if not service or service.status != "approved":
        return target, "not_set_up"
    return target, None


def ring(app, db, account_id, actor, store_command, background_tasks):
    """Rings a member's phone for 2 minutes at most. actor is the account that asked. Returns
    None once the ring is sent, otherwise the problem check() found.
    """
    target, problem = check(db, account_id)
    if problem:
        return problem
    now = int(time.time())
    body = {
        "domain": "narahem.find-phone.v1",
        "household": db.get(ServiceState, 1).household_id,
        "id": secrets.token_hex(16),
        "issuer": SERVICE_ID,
        "target": target.id,
        "action": "ring",
        "issued_at": now,
        "expires_at": now + 120,
    }
    signature = app.state.enrollment_signer.sign(canonical(body)).signature
    command = FindCommandInput.model_validate(
        {"body": body, "signature": base64.b64encode(signature).decode()}
    )
    store_command(db, command, actor, target, background_tasks)
    return None
