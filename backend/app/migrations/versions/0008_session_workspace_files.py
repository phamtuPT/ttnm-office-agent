"""Remember the documents opened in a local workspace session."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("chat_sessions", sa.Column("workspace_files", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("chat_sessions", "workspace_files")
