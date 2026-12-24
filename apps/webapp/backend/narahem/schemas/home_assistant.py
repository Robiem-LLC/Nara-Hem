"""What the admin, and Home Assistant, send about Home Assistant keys and members."""

from typing import Annotated

from pydantic import Field

from .base import Input

AccountId = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]


class HomeAssistantMembersInput(Input):
    """The members a key may see."""

    members: list[AccountId] = Field(max_length=64)


class HomeAssistantKeyChange(HomeAssistantMembersInput):
    """What the admin can change on a key: who it sees and whether it may manage members."""

    manage: bool = False


class HomeAssistantKeyInput(HomeAssistantKeyChange):
    """A new key: a name to recognise it by, the members it may see and whether it may manage
    members.
    """

    name: str = Field(min_length=1, max_length=64)


class RingInput(Input):
    """Ringing a phone, or re-sending or revoking from Home Assistant, takes no options."""


class HomeAssistantInviteInput(Input):
    """Someone Home Assistant invites: an email address or phone number."""

    contact: str = Field(min_length=3, max_length=254)
