"""Add forensic fields to transactions.

Revision ID: 20261219_0005
Revises: 20261219_0004
Create Date: 2026-12-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_0005"
down_revision: str | None = "20261219_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("transactions", sa.Column("transaction_id", sa.String(length=64), nullable=True))
    op.add_column(
        "transactions",
        sa.Column(
            "verification_status",
            sa.String(length=16),
            nullable=False,
            server_default="unverified",
        ),
    )
    op.add_column(
        "transactions",
        sa.Column(
            "evidence_source",
            sa.String(length=16),
            nullable=False,
            server_default="csv",
        ),
    )


def downgrade() -> None:
    op.drop_column("transactions", "evidence_source")
    op.drop_column("transactions", "verification_status")
    op.drop_column("transactions", "transaction_id")
