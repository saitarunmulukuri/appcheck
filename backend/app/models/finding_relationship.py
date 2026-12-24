from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class FindingRelationship(Base):
    """Evidence-backed correlation edge between two findings in a scan."""

    __tablename__ = "finding_relationships"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scan_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("scans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    source_finding_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("findings.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    target_finding_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("findings.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    relationship_type: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence: Mapped[str] = mapped_column(String(16), nullable=False)
    is_inferred: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    evidence: Mapped[str] = mapped_column(Text, nullable=False, default="")
