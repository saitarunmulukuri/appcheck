"""Create the transaction_links table.

Revision ID: 20261219_0006
Revises: 20261219_0005
Create Date: 2026-12-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_0006"
down_revision: str | None = "20261219_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "transaction_links",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("left_id", sa.Integer(), nullable=False),
        sa.Column("right_id", sa.Integer(), nullable=False),
        sa.Column("match_type", sa.String(length=32), nullable=False),
        sa.Column("confidence", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["left_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["right_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("left_id", "right_id", name="uq_transaction_links_pair"),
    )
    op.create_index("ix_transaction_links_left_id", "transaction_links", ["left_id"])
    op.create_index("ix_transaction_links_right_id", "transaction_links", ["right_id"])


def downgrade() -> None:
    op.drop_index("ix_transaction_links_right_id", table_name="transaction_links")
    op.drop_index("ix_transaction_links_left_id", table_name="transaction_links")
    op.drop_table("transaction_links")
