"""Remember which refresh token replaced each retired one, so a phone that never received its new
token can recover instead of being signed out.

Revision ID: 0012
Revises: 0011
"""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("native_refresh_retired") as batch:
        batch.add_column(sa.Column("successor", sa.String(64), nullable=True))
        batch.add_column(
            sa.Column("recovered", sa.Boolean(), nullable=False, server_default=sa.false())
        )


def downgrade():
    with op.batch_alter_table("native_refresh_retired") as batch:
        batch.drop_column("recovered")
        batch.drop_column("successor")
