"""Home Assistant keys that may also invite and revoke members.

Revision ID: 0014
Revises: 0013
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("home_assistant_keys") as batch:
        batch.add_column(
            sa.Column("manage", sa.Boolean(), nullable=False, server_default=sa.false())
        )


def downgrade():
    with op.batch_alter_table("home_assistant_keys") as batch:
        batch.drop_column("manage")
