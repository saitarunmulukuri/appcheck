from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class ScanPermission(Base):
    """Informational permission observation extracted from an APK."""

    __tablename__ = "scan_permissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scan_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("scans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    permission_name: Mapped[str] = mapped_column(String(128), nullable=False)
    declared: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    granted: Mapped[bool | None] = mapped_column(Boolean, nullable=True, default=None)
    runtime_observed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sensitive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False, default="")
    api_usage_detected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    code_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_engines_json: Mapped[str | None] = mapped_column(Text, nullable=True)
