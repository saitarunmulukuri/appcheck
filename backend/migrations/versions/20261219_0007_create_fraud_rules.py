"""Create fraud rules and flags, seeding each rule's recommendation.

Revision ID: 20261219_0007
Revises: 20261219_0006
Create Date: 2026-12-20
"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_0007"
down_revision: str | None = "20261219_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

RULES = (
    (
        "duplicate_reference",
        "Duplicate reference number",
        "The same UPI reference appears on more than one transaction.",
        "Check with the recipient whether this was actually two separate payments, "
        "or contact the app's support if you believe it is a billing error.",
    ),
    (
        "amount_mismatch",
        "Amount mismatch between sources",
        "Two records share a reference number but report different amounts.",
        "Compare both records against your bank statement before treating either "
        "amount as correct.",
    ),
    (
        "missing_confirmation",
        "Missing bank confirmation",
        "A payment claims success but no matching record exists in another source.",
        "Verify with your bank statement before treating this payment as settled.",
    ),
    (
        "repeated_failed",
        "Repeated failed transactions",
        "Several transactions with the same amount and recipient failed.",
        "If you kept retrying a payment, confirm with your bank that only one "
        "succeeded; otherwise review the app's recent activity.",
    ),
    (
        "unusual_frequency",
        "Unusual transaction frequency",
        "More than five transactions occurred within ten minutes.",
        "Review this account's recent activity for unauthorised use, and change "
        "your UPI PIN if you do not recognise these payments.",
    ),
    (
        "conflicting_status",
        "Conflicting status across sources",
        "Linked records from different sources report different statuses.",
        "Check the final status in your bank statement; the app and the statement " "disagree.",
    ),
)


def upgrade() -> None:
    op.create_table(
        "rule_settings",
        sa.Column("rule_id", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("recommendation", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("rule_id"),
    )
    op.create_table(
        "fraud_flags",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("rule_id", sa.String(length=64), nullable=False),
        sa.Column("transaction_id", sa.Integer(), nullable=False),
        sa.Column("evidence", sa.Text(), nullable=True),
        sa.Column("confidence", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_fraud_flags_rule_id", "fraud_flags", ["rule_id"])
    op.create_index("ix_fraud_flags_transaction_id", "fraud_flags", ["transaction_id"])

    now = datetime.now(UTC)
    rule_table = sa.table(
        "rule_settings",
        sa.column("rule_id", sa.String),
        sa.column("title", sa.String),
        sa.column("description", sa.Text),
        sa.column("recommendation", sa.Text),
        sa.column("enabled", sa.Boolean),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    op.bulk_insert(
        rule_table,
        [
            {
                "rule_id": rule_id,
                "title": title,
                "description": description,
                "recommendation": recommendation,
                "enabled": True,
                "updated_at": now,
            }
            for rule_id, title, description, recommendation in RULES
        ],
    )


def downgrade() -> None:
    op.drop_index("ix_fraud_flags_transaction_id", table_name="fraud_flags")
    op.drop_index("ix_fraud_flags_rule_id", table_name="fraud_flags")
    op.drop_table("fraud_flags")
    op.drop_table("rule_settings")
