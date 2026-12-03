"""Browser sign-in sessions and the native apps' rotating refresh grants."""

from sqlalchemy import (
    Boolean,
    Float,
    ForeignKey,
    String,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class LoginSession(Base):
    """A browser login session."""

    __tablename__ = "sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    csrf: Mapped[str] = mapped_column(String(64))
    expires: Mapped[float] = mapped_column(Float)


class NativeRefreshSession(Base):
    """A phone app's rotating refresh token. Independent of the device's encryption keys."""

    __tablename__ = "native_refresh_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    expires: Mapped[float] = mapped_column(Float)


class RetiredNativeRefresh(Base):
    """Digest of a rotated refresh token, kept to detect reuse of a stolen copy."""

    __tablename__ = "native_refresh_retired"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    retired: Mapped[float] = mapped_column(Float)
    expires: Mapped[float] = mapped_column(Float)
    # Digest of the token issued in its place, so a phone that never received that token (a lost
    # response) can be given a new one once, instead of being signed out.
    successor: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # True if it was retired by that recovery: then it was never received, and a later use of it
    # means a copy exists.
    recovered: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
