"""Persist roots granted through the local folder picker."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("workspaces", sa.Column("root_path", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("workspaces", "root_path")
