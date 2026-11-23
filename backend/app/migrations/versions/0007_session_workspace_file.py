"""Persist the starter file of a local workspace session."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("chat_sessions", sa.Column("workspace_file", sa.String(), nullable=True))


def downgrade():
    op.drop_column("chat_sessions", "workspace_file")
