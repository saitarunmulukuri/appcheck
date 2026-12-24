"""Isolated subprocess entrypoint for running Quark Engine rules against one APK."""

import argparse
import json
from pathlib import Path
from typing import Any

from quark import __version__ as QUARK_VERSION
from quark.core.quark import Quark
from quark.core.struct.ruleobject import RuleObject


def execute_quark(apk_path: Path, rules_dir: Path) -> dict[str, Any]:
    """Run all valid Quark rules in rules_dir against apk_path."""
    rule_files = sorted(rules_dir.glob("*.json"))
    if not rule_files:
        raise FileNotFoundError(f"No JSON rule files found in {rules_dir}")

    quark_instance = Quark(str(apk_path), core_library="dextrace", auto_fix_checksum=False)
    loaded_rules = 0
    skipped_rules = 0
    warnings: list[str] = []

    for rule_file in rule_files:
        try:
            raw_data = json.loads(rule_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            skipped_rules += 1
            if len(warnings) < 20:
                warnings.append(f"Skipped unreadable rule {rule_file.name}: {exc}")
            continue

        rule_items = raw_data if isinstance(raw_data, list) else [raw_data]
        for rule_data in rule_items:
            if not isinstance(rule_data, dict):
                continue
            try:
                rule_obj = RuleObject(str(rule_file), rule_data)
                quark_instance.run(rule_obj)
                loaded_rules += 1
                # Require both native APIs of the rule to appear (Level 3+ / >=60%).
                if len(rule_obj.api) >= 2 and rule_obj.check_item[2]:
                    quark_instance.generate_json_report(rule_obj)
            except Exception as exc:
                skipped_rules += 1
                if len(warnings) < 20:
                    warnings.append(f"Rule {rule_file.name} error: {type(exc).__name__}")

    report: dict[str, Any] = quark_instance.get_json_report()
    report["quark_version"] = QUARK_VERSION
    report["rule_count"] = loaded_rules
    report["skipped_rules"] = skipped_rules
    report["warnings"] = warnings
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Execute Quark Engine on a single APK")
    parser.add_argument("--apk", required=True)
    parser.add_argument("--rules-dir", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    apk_path = Path(args.apk).resolve()
    rules_dir = Path(args.rules_dir).resolve()
    output_path = Path(args.output).resolve()

    result = execute_quark(apk_path, rules_dir)
    output_path.write_text(json.dumps(result), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
