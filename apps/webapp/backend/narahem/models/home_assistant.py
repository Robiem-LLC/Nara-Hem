"""Home Assistant access keys: what lets a Home Assistant server read the household."""

from sqlalchemy import Boolean, Float, ForeignKey, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class HomeAssistantKey(Base):
    """An access key the admin made for Home Assistant. Only its digest is stored; the key is
    shown once. It reads the members listed here (or, with everyone, every member, including
    people who join later), as the admin who made it would see them, and can ring their
    phones. With manage, it can also invite, re-invite and revoke members and change who it
    sees. Revoking it, or the admin losing their role, ends it.
    """

    __tablename__ = "home_assistant_keys"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    account_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(64))
    token: Mapped[str] = mapped_column(String(64), unique=True)
    # JSON list of the account IDs Home Assistant may see.
    members: Mapped[str] = mapped_column(Text)
    manage: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    everyone: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created: Mapped[float] = mapped_column(Float)
    last_used: Mapped[float | None] = mapped_column(Float)
