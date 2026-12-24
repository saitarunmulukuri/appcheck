import xml.etree.ElementTree as ET
from typing import Any
from zipfile import ZipFile

from androguard.core.apk import APK

from app.scanners.base import Confidence, NormalisedFinding, Severity

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


def _android_attr(element: ET.Element, name: str) -> str | None:
    value = element.attrib.get(f"{ANDROID_NS}{name}")
    if value is not None:
        return value
    return element.attrib.get(name)


def _bool_attr(element: ET.Element, name: str) -> bool | None:
    raw = _android_attr(element, name)
    if raw is None:
        return None
    normalized = raw.strip().lower()
    if normalized in {"true", "1"}:
        return True
    if normalized in {"false", "0"}:
        return False
    return None


def _is_launcher_activity(element: ET.Element) -> bool:
    for intent_filter in element.findall("intent-filter"):
        actions = {_android_attr(node, "name") for node in intent_filter.findall("action")}
        categories = {_android_attr(node, "name") for node in intent_filter.findall("category")}
        if (
            "android.intent.action.MAIN" in actions
            and "android.intent.category.LAUNCHER" in categories
        ):
            return True
    return False


def _qualify_component(package_name: str | None, name: str) -> str:
    if name.startswith(".") and package_name:
        return f"{package_name}{name}"
    if "." not in name and package_name:
        return f"{package_name}.{name}"
    return name


def _safe_int(value: object) -> int | None:
    try:
        if value in (None, ""):
            return None
        return int(str(value))
    except (TypeError, ValueError):
        return None


def extract_apk_structure(apk: APK) -> dict[str, Any]:
    """Extract real APK packaging and manifest structure metadata."""
    package_name = apk.get_package() or None
    app_name = apk.get_app_name() or None
    version_name = apk.get_androidversion_name() or None
    version_code = _safe_int(apk.get_androidversion_code())
    min_sdk = _safe_int(apk.get_min_sdk_version())
    target_sdk = _safe_int(apk.get_target_sdk_version())
    dex_names = list(apk.get_dex_names() or [])
    files = list(apk.get_files() or [])

    return {
        "application_name": app_name,
        "package_name": package_name,
        "version_name": version_name,
        "version_code": version_code,
        "min_sdk": min_sdk,
        "target_sdk": target_sdk,
        "effective_target_sdk": apk.get_effective_target_sdk_version(),
        "dex_files": dex_names,
        "dex_count": len(dex_names),
        "apk_file_count": len(files),
        "activities": list(apk.get_activities() or []),
        "services": list(apk.get_services() or []),
        "receivers": list(apk.get_receivers() or []),
        "providers": list(apk.get_providers() or []),
        "permissions": list(apk.get_permissions() or []),
        "signing_v1": bool(apk.is_signed_v1()),
        "signing_v2": bool(apk.is_signed_v2()),
        "signing_v3": bool(apk.is_signed_v3()),
    }


def _analyse_network_security_configs(apk: APK) -> list[NormalisedFinding]:
    """Inspect plain-text XML network security configs if packaged uncompressed/UTF-8."""
    findings: list[NormalisedFinding] = []
    apk_filename = apk.get_filename()
    if not apk_filename:
        return findings
    try:
        with ZipFile(apk_filename, "r") as archive:
            xml_candidates = [
                name
                for name in archive.namelist()
                if name.startswith("res/xml") and name.endswith(".xml")
            ]
            for name in xml_candidates:
                raw = archive.read(name)
                text = raw.decode("utf-8", errors="ignore")
                if "network-security-config" not in text:
                    continue
                try:
                    root = ET.fromstring(text)
                except ET.ParseError:
                    continue
                for tag in ("base-config", "domain-config"):
                    for cfg in root.findall(f".//{tag}"):
                        if (cfg.attrib.get("cleartextTrafficPermitted") or "").lower() == "true":
                            findings.append(
                                NormalisedFinding(
                                    title="Cleartext traffic allowed in network security config",
                                    description=(
                                        f'{tag} sets cleartextTrafficPermitted="true" in {name}.'
                                    ),
                                    severity=Severity.HIGH,
                                    confidence=Confidence.HIGH,
                                    category="manifest",
                                    verification_status="automated",
                                    masvs_category="MASVS-NETWORK-1",
                                    evidence=f'{name}: <{tag} cleartextTrafficPermitted="true">',
                                    file_path=name,
                                    source="androguard",
                                    source_rule_id="androguard.nsc.cleartext_permitted",
                                    affected_component=tag,
                                    references=("OWASP MASVS-NETWORK-1", "CWE-319"),
                                    recommendation=(
                                        'Set cleartextTrafficPermitted="false" in '
                                        "base-config and enforce HTTPS endpoints."
                                    ),
                                )
                            )
                for cert in root.findall(".//certificates"):
                    if (cert.attrib.get("src") or "").lower() == "user":
                        findings.append(
                            NormalisedFinding(
                                title="Network security config trusts user-installed certificates",
                                description=(
                                    f'{name} includes <certificates src="user"/> in '
                                    "trust-anchors, allowing user CAs to intercept TLS."
                                ),
                                severity=Severity.MEDIUM,
                                confidence=Confidence.HIGH,
                                category="manifest",
                                verification_status="automated",
                                masvs_category="MASVS-NETWORK-1",
                                evidence=f'{name}: <certificates src="user"/>',
                                file_path=name,
                                source="androguard",
                                source_rule_id="androguard.nsc.user_certs",
                                references=("OWASP MASVS-NETWORK-1", "CWE-295"),
                                recommendation=(
                                    "Remove user trust anchors from release builds or "
                                    "restrict them to debug-overrides only."
                                ),
                            )
                        )
    except Exception:
        return findings
    return findings


def analyse_manifest(apk: APK, structure: dict[str, Any]) -> list[NormalisedFinding]:
    """Run evidence-backed AndroidManifest.xml checks via Androguard."""
    findings: list[NormalisedFinding] = []
    manifest_xml = apk.get_android_manifest_xml()
    if manifest_xml is None:
        return findings

    package_name = structure.get("package_name")
    application = manifest_xml.find("application")
    if application is not None:
        if _bool_attr(application, "debuggable") is True:
            findings.append(
                NormalisedFinding(
                    title='Application is debuggable (android:debuggable="true")',
                    description=(
                        "The manifest enables debugging, allowing attackers with device/ADB "
                        "access to inspect runtime memory or attach a debugger."
                    ),
                    severity=Severity.HIGH,
                    confidence=Confidence.HIGH,
                    category="manifest",
                    verification_status="automated",
                    masvs_category="MASVS-RESILIENCE-2",
                    evidence="application@android:debuggable=true",
                    file_path="AndroidManifest.xml",
                    source="androguard",
                    source_rule_id="androguard.manifest.debuggable",
                    affected_component="application",
                    references=("OWASP MASVS-RESILIENCE-2", "CWE-489"),
                    recommendation='Set android:debuggable="false" in release builds.',
                )
            )

        if _bool_attr(application, "allowBackup") is True:
            findings.append(
                NormalisedFinding(
                    title='Application backup enabled (android:allowBackup="true")',
                    description=(
                        "Android backup is permitted in the manifest, which may allow app "
                        "preferences and private files to be backed up unless excluded."
                    ),
                    severity=Severity.MEDIUM,
                    confidence=Confidence.HIGH,
                    category="manifest",
                    verification_status="automated",
                    masvs_category="MASVS-STORAGE-1",
                    evidence="application@android:allowBackup=true",
                    file_path="AndroidManifest.xml",
                    source="androguard",
                    source_rule_id="androguard.manifest.allow_backup",
                    affected_component="application",
                    references=("OWASP MASVS-STORAGE-1", "CWE-921"),
                    recommendation=(
                        'Set android:allowBackup="false" or restrict backed-up files with '
                        "dataExtractionRules / fullBackupContent."
                    ),
                )
            )

        if _bool_attr(application, "usesCleartextTraffic") is True:
            findings.append(
                NormalisedFinding(
                    title='Cleartext network traffic permitted (usesCleartextTraffic="true")',
                    description=(
                        "The application permits unencrypted HTTP network connections in "
                        "AndroidManifest.xml."
                    ),
                    severity=Severity.HIGH,
                    confidence=Confidence.HIGH,
                    category="manifest",
                    verification_status="automated",
                    masvs_category="MASVS-NETWORK-1",
                    evidence="application@android:usesCleartextTraffic=true",
                    file_path="AndroidManifest.xml",
                    source="androguard",
                    source_rule_id="androguard.manifest.cleartext_traffic",
                    affected_component="application",
                    references=("OWASP MASVS-NETWORK-1", "CWE-319"),
                    recommendation='Set android:usesCleartextTraffic="false" and use HTTPS.',
                )
            )

        for tag in ("activity", "activity-alias", "service", "receiver", "provider"):
            for comp in application.findall(tag):
                raw_name = _android_attr(comp, "name") or ""
                if not raw_name:
                    continue
                if tag == "activity" and _is_launcher_activity(comp):
                    continue
                explicit_exported = _bool_attr(comp, "exported")
                has_intent_filter = comp.find("intent-filter") is not None
                is_exported = explicit_exported is True or (
                    explicit_exported is None and has_intent_filter
                )
                if not is_exported:
                    continue
                perm = _android_attr(comp, "permission")
                if tag == "provider":
                    perm = (
                        perm
                        or _android_attr(comp, "writePermission")
                        or _android_attr(comp, "readPermission")
                    )
                if perm:
                    continue
                fq_component = _qualify_component(package_name, raw_name)
                reason = (
                    'android:exported="true"'
                    if explicit_exported is True
                    else "implicit export via intent-filter"
                )
                severity = Severity.HIGH if tag in {"service", "provider"} else Severity.MEDIUM
                findings.append(
                    NormalisedFinding(
                        title=f"Unprotected exported {tag}: {fq_component}",
                        description=(
                            f"The {tag} component '{fq_component}' is exported ({reason}) without "
                            "an enforcing android:permission guard."
                        ),
                        severity=severity,
                        confidence=Confidence.HIGH,
                        category="manifest",
                        verification_status="automated",
                        masvs_category="MASVS-PLATFORM-1",
                        evidence=(
                            f'<{tag} android:name="{fq_component}" ' f"({reason}, no permission)>"
                        ),
                        file_path="AndroidManifest.xml",
                        source="androguard",
                        source_rule_id=f"androguard.manifest.exported_{tag}",
                        affected_component=fq_component,
                        references=("OWASP MASVS-PLATFORM-1", "CWE-926"),
                        recommendation=(
                            'Set android:exported="false" if internal-only, or require a '
                            "signature-level permission and validate incoming Intents."
                        ),
                    )
                )

    findings.extend(_analyse_network_security_configs(apk))
    return findings
