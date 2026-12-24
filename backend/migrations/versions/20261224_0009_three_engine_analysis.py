"""Add multi-engine scan tracking, unified finding fields, permissions and relationships.

Revision ID: 20261224_0009
Revises: 20261222_0008
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261224_0009"
down_revision: str | None = "20261222_0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("scans", sa.Column("risk_score", sa.Integer(), nullable=True))
    op.add_column("scans", sa.Column("risk_grade", sa.String(length=2), nullable=True))
    op.add_column("scans", sa.Column("risk_level", sa.String(length=16), nullable=True))
    op.add_column(
        "scans",
        sa.Column(
            "scan_completeness",
            sa.String(length=32),
            nullable=False,
            server_default="complete",
        ),
    )

    op.add_column("findings", sa.Column("source_rule_id", sa.String(length=128), nullable=True))
    op.add_column("findings", sa.Column("affected_component", sa.String(length=255), nullable=True))
    op.add_column("findings", sa.Column("affected_class", sa.String(length=255), nullable=True))
    op.add_column("findings", sa.Column("affected_method", sa.String(length=255), nullable=True))
    op.add_column("findings", sa.Column("permission_name", sa.String(length=128), nullable=True))
    op.add_column("findings", sa.Column("references_json", sa.Text(), nullable=True))
    op.add_column("findings", sa.Column("fingerprint", sa.String(length=64), nullable=True))
    op.add_column("findings", sa.Column("contributing_engines_json", sa.Text(), nullable=True))
    op.add_column(
        "findings",
        sa.Column("first_detected_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_findings_fingerprint", "findings", ["fingerprint"], unique=False)

    op.create_table(
        "scan_engines",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scan_id", sa.String(length=36), nullable=False),
        sa.Column("engine_name", sa.String(length=32), nullable=False),
        sa.Column("engine_version", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("finding_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("warnings_json", sa.Text(), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["scan_id"], ["scans.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scan_engines_scan_id", "scan_engines", ["scan_id"], unique=False)

    op.create_table(
        "scan_permissions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scan_id", sa.String(length=36), nullable=False),
        sa.Column("permission_name", sa.String(length=128), nullable=False),
        sa.Column("declared", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("granted", sa.Boolean(), nullable=True),
        sa.Column("runtime_observed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sensitive", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("purpose", sa.Text(), nullable=False, server_default=""),
        sa.Column("api_usage_detected", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("code_evidence", sa.Text(), nullable=True),
        sa.Column("recommended_action", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_engines_json", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["scan_id"], ["scans.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scan_permissions_scan_id", "scan_permissions", ["scan_id"], unique=False)

    op.create_table(
        "finding_relationships",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scan_id", sa.String(length=36), nullable=False),
        sa.Column("source_finding_id", sa.Integer(), nullable=False),
        sa.Column("target_finding_id", sa.Integer(), nullable=False),
        sa.Column("relationship_type", sa.String(length=64), nullable=False),
        sa.Column("confidence", sa.String(length=16), nullable=False),
        sa.Column("is_inferred", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("evidence", sa.Text(), nullable=False, server_default=""),
        sa.ForeignKeyConstraint(["scan_id"], ["scans.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_finding_id"], ["findings.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["target_finding_id"], ["findings.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_finding_relationships_scan_id", "finding_relationships", ["scan_id"], unique=False
    )
    op.create_index(
        "ix_finding_relationships_source_finding_id",
        "finding_relationships",
        ["source_finding_id"],
        unique=False,
    )
    op.create_index(
        "ix_finding_relationships_target_finding_id",
        "finding_relationships",
        ["target_finding_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_finding_relationships_target_finding_id", table_name="finding_relationships")
    op.drop_index("ix_finding_relationships_source_finding_id", table_name="finding_relationships")
    op.drop_index("ix_finding_relationships_scan_id", table_name="finding_relationships")
    op.drop_table("finding_relationships")

    op.drop_index("ix_scan_permissions_scan_id", table_name="scan_permissions")
    op.drop_table("scan_permissions")

    op.drop_index("ix_scan_engines_scan_id", table_name="scan_engines")
    op.drop_table("scan_engines")

    op.drop_index("ix_findings_fingerprint", table_name="findings")
    with op.batch_alter_table("findings") as batch_op:
        batch_op.drop_column("first_detected_at")
        batch_op.drop_column("contributing_engines_json")
        batch_op.drop_column("fingerprint")
        batch_op.drop_column("references_json")
        batch_op.drop_column("permission_name")
        batch_op.drop_column("affected_method")
        batch_op.drop_column("affected_class")
        batch_op.drop_column("affected_component")
        batch_op.drop_column("source_rule_id")

    with op.batch_alter_table("scans") as batch_op:
        batch_op.drop_column("scan_completeness")
        batch_op.drop_column("risk_level")
        batch_op.drop_column("risk_grade")
        batch_op.drop_column("risk_score")
