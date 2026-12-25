"""Isolated subprocess entrypoint for running Quark Engine rules against one APK."""

import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

from quark import __version__ as QUARK_VERSION
from quark.core.quark import Quark
from quark.core.struct.ruleobject import RuleObject


def _install_fast_api_lookup(quark_instance: Quark) -> None:
    """Replace Quark's repeated full-method-table scans with a single O(M) index + cache.

    Preserves Quark's exact semantics:
    1. Tries apkinfo.find_method(class_name, method_name, descriptor_name) first.
    2. Otherwise checks methods matching (method_name, descriptor_name) with empty bytecode
       and walks superclass_relationships to find subclasses of class_name.
    3. Caches both per-method empty-bytecode checks and final lookup results across rules.
    """
    apkinfo = quark_instance.apkinfo
    methods_by_name_desc: dict[tuple[str, str], list[Any]] = defaultdict(list)
    for method in apkinfo.all_methods:
        methods_by_name_desc[(method.name, method.descriptor)].append(method)

    bytecode_empty_cache: dict[Any, bool] = {}
    api_usage_cache: dict[tuple[str, str, str], list[Any]] = {}
    superclasses = apkinfo.superclass_relationships

    def fast_find_api_usage(class_name: str, method_name: str, descriptor_name: str) -> list[Any]:
        key = (class_name, method_name, descriptor_name)
        cached = api_usage_cache.get(key)
        if cached is not None:
            return cached

        source_method = apkinfo.find_method(class_name, method_name, descriptor_name)
        if source_method:
            result = list(source_method)
            api_usage_cache[key] = result
            return result

        candidates = methods_by_name_desc.get((method_name, descriptor_name))
        if not candidates:
            api_usage_cache[key] = []
            return []

        method_list: list[Any] = []
        stop_classes = {class_name, "Ljava/lang/Object;"}
        for method in candidates:
            is_empty = bytecode_empty_cache.get(method)
            if is_empty is None:
                is_empty = next(apkinfo.get_method_bytecode(method), None) is None
                bytecode_empty_cache[method] = is_empty
            if not is_empty:
                continue

            current_class_set = {method.class_name}
            visited: set[str] = set()
            while current_class_set and not current_class_set.intersection(stop_classes):
                visited.update(current_class_set)
                next_class_set: set[str] = set()
                for clazz in current_class_set:
                    for parent in superclasses[clazz]:
                        if parent not in visited:
                            next_class_set.add(parent)
                current_class_set = next_class_set

            if class_name in current_class_set:
                method_list.append(method)

        api_usage_cache[key] = method_list
        return method_list

    quark_instance.find_api_usage = fast_find_api_usage


def execute_quark(apk_path: Path, rules_dir: Path) -> dict[str, Any]:
    """Run all valid Quark rules in rules_dir against apk_path."""
    rule_files = sorted(rules_dir.glob("*.json"))
    if not rule_files:
        raise FileNotFoundError(f"No JSON rule files found in {rules_dir}")

    quark_instance = Quark(str(apk_path), core_library="dextrace", auto_fix_checksum=False)
    _install_fast_api_lookup(quark_instance)
    is_dex_only = quark_instance.apkinfo.ret_type == "DEX"
    apk_permissions = set(quark_instance.apkinfo.permissions)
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
                # Fast Level-1 permission pre-check (matches Quark.run Level 1 identically).
                if not is_dex_only:
                    req_perms = rule_data.get("permission") or ()
                    if req_perms and not set(req_perms).issubset(apk_permissions):
                        loaded_rules += 1
                        continue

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
