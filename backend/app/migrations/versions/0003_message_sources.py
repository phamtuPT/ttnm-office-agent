"""Store verified document sources alongside chat messages."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("messages", sa.Column("sources", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("messages", "sources")
