"""Home Assistant keys that see everyone in the household, including people who join later.

Revision ID: 0015
Revises: 0014
"""

import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("home_assistant_keys") as batch:
        batch.add_column(
            sa.Column("everyone", sa.Boolean(), nullable=False, server_default=sa.false())
        )


def downgrade():
    with op.batch_alter_table("home_assistant_keys") as batch:
        batch.drop_column("everyone")
