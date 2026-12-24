from app.scanners.androguard.normaliser import normalise_androguard_report
from app.scanners.base import NormalisedFinding
from app.scanners.mobsf.normaliser import normalise_mobsf_report
from app.scanners.quark.normaliser import normalise_quark_report


def normalise_report(report_text: str, *, engine: str = "mobsf") -> list[NormalisedFinding]:
    """Turn a raw scanner report into normalised findings for the specified engine."""
    if engine == "mobsf":
        return normalise_mobsf_report(report_text)
    if engine == "androguard":
        return normalise_androguard_report(report_text)
    if engine == "quark":
        return normalise_quark_report(report_text)
    raise ValueError(f"Unsupported scanner engine: {engine}")
