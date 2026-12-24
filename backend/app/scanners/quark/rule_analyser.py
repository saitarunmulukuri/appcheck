import json
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from quark import config as quark_config


@dataclass(frozen=True)
class QuarkExecutionOutput:
    """Raw structured output returned from Quark subprocess execution."""

    report_json: str
    report_data: dict[str, Any]
    warnings: list[str] = field(default_factory=list)


def resolve_rules_dir(configured_dir: str = "") -> Path | None:
    """Resolve and validate the Quark Engine rules directory if present and populated."""
    candidates: list[Path] = []
    if configured_dir.strip():
        candidates.append(Path(configured_dir.strip()))
    candidates.append(Path(quark_config.DIR_PATH))

    for candidate in candidates:
        if candidate.is_dir() and any(candidate.glob("*.json")):
            return candidate
    return None


def count_rule_files(rules_dir: Path) -> int:
    """Count available JSON rule files in a validated rules directory."""
    return sum(1 for _ in rules_dir.glob("*.json"))


class QuarkExecutionError(Exception):
    """Raised when Quark Engine fails, times out, or produces invalid output."""


def run_quark_subprocess(
    apk_path: Path,
    rules_dir: Path,
    *,
    timeout_seconds: int = 300,
) -> QuarkExecutionOutput:
    """Run Quark analysis in an isolated child process with a strict timeout."""
    with tempfile.TemporaryDirectory(prefix="appcheck_quark_") as tmp_dir:
        output_file = Path(tmp_dir) / "quark_report.json"
        cmd = [
            sys.executable,
            "-m",
            "app.scanners.quark.runner",
            "--apk",
            str(apk_path),
            "--rules-dir",
            str(rules_dir),
            "--output",
            str(output_file),
        ]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
                check=False,
                shell=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise QuarkExecutionError(
                f"Quark Engine exceeded the {timeout_seconds}s execution timeout"
            ) from exc
        except OSError as exc:
            raise QuarkExecutionError(f"Failed to launch Quark Engine runner: {exc}") from exc

        if proc.returncode != 0:
            err_tail = (proc.stderr or proc.stdout or "unknown error").strip().splitlines()[-1:]
            detail = err_tail[0][:300] if err_tail else f"exit code {proc.returncode}"
            raise QuarkExecutionError(f"Quark Engine exited with code {proc.returncode}: {detail}")

        if not output_file.is_file():
            raise QuarkExecutionError("Quark Engine finished without writing a report file")

        report_text = output_file.read_text(encoding="utf-8")
        try:
            parsed: Any = json.loads(report_text)
        except json.JSONDecodeError as exc:
            raise QuarkExecutionError("Quark Engine produced invalid JSON output") from exc
        if not isinstance(parsed, dict):
            raise QuarkExecutionError("Quark Engine output did not contain a JSON object")

        raw_warnings = parsed.get("warnings")
        warnings = [str(item) for item in raw_warnings] if isinstance(raw_warnings, list) else []
        return QuarkExecutionOutput(report_json=report_text, report_data=parsed, warnings=warnings)
