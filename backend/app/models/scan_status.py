from enum import Enum


class ScanStatus(str, Enum):
    """Lifecycle states from the project specification."""

    QUEUED = "Queued"
    VALIDATING = "Validating"
    SCANNING = "Scanning"
    PROCESSING_FINDINGS = "Processing findings"
    COMPLETED = "Completed"
    PARTIAL = "Partial"
    FAILED = "Failed"
