"""Local workspaces and per-file agent policies."""
import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "workspaces",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id")),
        sa.Column("root_id", sa.String(100), nullable=False, unique=True),
        sa.Column("display_name", sa.String(255), nullable=False),
        sa.Column("ancestors", sa.JSON(), nullable=False),
        sa.Column("rules", sa.JSON(), nullable=False),
        sa.Column("epoch", sa.Integer(), nullable=False),
    )
    op.execute("ALTER TABLE chat_sessions ADD COLUMN workspace_id VARCHAR(32) "
               "CONSTRAINT fk_chat_sessions_workspace_id REFERENCES workspaces(id)")
    op.add_column("turns", sa.Column("workspace_epoch", sa.Integer(), nullable=True))


def downgrade():
    op.drop_column("turns", "workspace_epoch")
    op.drop_column("chat_sessions", "workspace_id")
    op.drop_table("workspaces")
