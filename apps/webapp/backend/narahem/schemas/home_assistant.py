"""What the admin sends to make or change a Home Assistant access key."""

from typing import Annotated

from pydantic import Field

from .base import Input

AccountId = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]


class HomeAssistantMembersInput(Input):
    """The members a key may see."""

    members: list[AccountId] = Field(max_length=64)


class HomeAssistantKeyInput(HomeAssistantMembersInput):
    """A new key: a name to recognise it by and the members it may see."""

    name: str = Field(min_length=1, max_length=64)


class RingInput(Input):
    """Ringing a phone takes no options."""
