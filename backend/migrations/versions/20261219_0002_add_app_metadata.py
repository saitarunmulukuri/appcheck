"""Add app metadata columns to scans.

Revision ID: 20261219_0002
Revises: 20261219_0001
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_0002"
down_revision: str | None = "20261219_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("scans", sa.Column("application_name", sa.String(length=255), nullable=True))
    op.add_column("scans", sa.Column("package_name", sa.String(length=255), nullable=True))
    op.add_column("scans", sa.Column("version_name", sa.String(length=64), nullable=True))
    op.add_column("scans", sa.Column("version_code", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("scans", "version_code")
    op.drop_column("scans", "version_name")
    op.drop_column("scans", "package_name")
    op.drop_column("scans", "application_name")
