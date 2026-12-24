from collections import defaultdict
from dataclasses import dataclass

from androguard.core.analysis.analysis import Analysis

from app.scanners.base import Confidence, NormalisedFinding, Severity
from app.scanners.permissions_catalog import PERMISSION_API_MARKERS


@dataclass(frozen=True)
class DexAnalysisOutput:
    """Normalised DEX security findings plus API cross-references per permission."""

    findings: list[NormalisedFinding]
    permission_api_refs: dict[str, list[str]]
    stats: dict[str, int]


def _clean_class_name(raw: str) -> str:
    return raw.strip()


def _caller_pairs(method_analysis: object) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    get_xref_from = getattr(method_analysis, "get_xref_from", None)
    if get_xref_from is None:
        return pairs
    for cls_analysis, caller_method, _offset in get_xref_from():
        cls_name = str(getattr(cls_analysis, "name", "") or "")
        meth_name = str(getattr(caller_method, "name", "") or "")
        if cls_name and meth_name:
            pairs.append((cls_name, meth_name))
    return pairs


def _format_caller(pair: tuple[str, str]) -> str:
    return f"{pair[0]}->{pair[1]}"


def _is_framework_helper(class_name: str) -> bool:
    return class_name.startswith(
        (
            "Landroid/",
            "Landroidx/",
            "Lcom/google/android/material/",
            "Lkotlin/",
            "Lkotlinx/",
            "Ljava/",
            "Ljavax/",
        )
    )


def analyse_dex(analysis: Analysis) -> DexAnalysisOutput:
    """Inspect Dalvik DEX API xrefs and string literals for security indicators."""
    api_callers: dict[tuple[str, str], list[tuple[str, str]]] = defaultdict(list)
    permission_refs: dict[str, set[str]] = defaultdict(set)
    external_api_count = 0

    for meth_analysis in analysis.get_android_api_usage():
        external_api_count += 1
        api_class = _clean_class_name(str(meth_analysis.class_name))
        api_method = str(meth_analysis.name)
        callers = _caller_pairs(meth_analysis)
        if not callers:
            continue
        app_callers = [pair for pair in callers if not _is_framework_helper(pair[0])]
        effective_callers = app_callers or callers[:5]
        api_callers[(api_class, api_method)].extend(effective_callers)

        sig = f"{api_class.lstrip('L')}->{api_method}"
        for perm_name, markers in PERMISSION_API_MARKERS.items():
            if any(marker in sig for marker in markers):
                for caller in effective_callers[:5]:
                    permission_refs[perm_name].add(_format_caller(caller))

    string_callers: dict[str, set[tuple[str, str]]] = defaultdict(set)
    for str_analysis in analysis.get_strings():
        val = str_analysis.get_value()
        if not isinstance(val, str) or len(val) > 256:
            continue
        upper = val.upper()
        if any(
            token in upper
            for token in (
                "AES",
                "DES",
                "RC4",
                "MD5",
                "SHA-1",
                "SHA1",
                "ECB",
                "HTTP://",
                "ALLOW_ALL",
            )
        ):
            for cls_analysis, caller_method in str_analysis.get_xref_from():
                cls_name = str(getattr(cls_analysis, "name", "") or "")
                meth_name = str(getattr(caller_method, "name", "") or "")
                if cls_name and meth_name and not _is_framework_helper(cls_name):
                    string_callers[val].add((cls_name, meth_name))

    findings: list[NormalisedFinding] = []
    seen_rule_targets: set[tuple[str, str, str]] = set()

    def add_api_finding(
        *,
        rule_id: str,
        title: str,
        description: str,
        severity: Severity,
        confidence: Confidence,
        masvs: str,
        api_sig: str,
        caller: tuple[str, str],
        recommendation: str,
        verification_status: str = "automated",
        references: tuple[str, ...] = (),
        extra_evidence: str = "",
    ) -> None:
        key = (rule_id, caller[0], caller[1])
        if key in seen_rule_targets:
            return
        seen_rule_targets.add(key)
        ev = f"API {api_sig} referenced in {_format_caller(caller)}"
        if extra_evidence:
            ev = f"{ev} ({extra_evidence})"
        findings.append(
            NormalisedFinding(
                title=title,
                description=description,
                severity=severity,
                confidence=confidence,
                category="code",
                verification_status=verification_status,
                masvs_category=masvs,
                evidence=ev,
                file_path=caller[0].lstrip("L").rstrip(";"),
                source="androguard",
                source_rule_id=rule_id,
                affected_class=caller[0],
                affected_method=caller[1],
                references=references,
                recommendation=recommendation,
            )
        )

    # 1. WebView security configuration indicators
    webview_checks: tuple[tuple[str, str, str, str, Severity, Confidence, str], ...] = (
        (
            "Landroid/webkit/WebSettings;",
            "setJavaScriptEnabled",
            "androguard.dex.webview_js_enabled",
            "WebView JavaScript configuration detected",
            Severity.MEDIUM,
            Confidence.MEDIUM,
            "Ensure JavaScript is only enabled when required and limited to HTTPS origins.",
        ),
        (
            "Landroid/webkit/WebSettings;",
            "setAllowFileAccessFromFileURLs",
            "androguard.dex.webview_file_url_access",
            "WebView allowFileAccessFromFileURLs API usage",
            Severity.HIGH,
            Confidence.MEDIUM,
            "Disable setAllowFileAccessFromFileURLs(false) to prevent cross-file script access.",
        ),
        (
            "Landroid/webkit/WebSettings;",
            "setAllowUniversalAccessFromFileURLs",
            "androguard.dex.webview_universal_file_access",
            "WebView allowUniversalAccessFromFileURLs API usage",
            Severity.HIGH,
            Confidence.MEDIUM,
            "Disable setAllowUniversalAccessFromFileURLs(false) to isolate WebView origins.",
        ),
        (
            "Landroid/webkit/WebView;",
            "addJavascriptInterface",
            "androguard.dex.webview_js_bridge",
            "WebView JavaScript bridge (addJavascriptInterface) detected",
            Severity.MEDIUM,
            Confidence.MEDIUM,
            "Restrict JavaScript bridges to trusted origins with @JavascriptInterface.",
        ),
    )
    for cls_name, meth_name, rule_id, title, sev, conf, rec in webview_checks:
        for caller in api_callers.get((cls_name, meth_name), [])[:5]:
            add_api_finding(
                rule_id=rule_id,
                title=title,
                description=f"The application invokes {cls_name}->{meth_name}.",
                severity=sev,
                confidence=conf,
                masvs="MASVS-PLATFORM-2",
                api_sig=f"{cls_name}->{meth_name}",
                caller=caller,
                recommendation=rec,
                verification_status="needs_manual_review",
                references=("OWASP MASVS-PLATFORM-2", "CWE-749"),
            )

    # 2. Weak cryptographic algorithm indicators (require literal + API in same method)
    cipher_callers = set(api_callers.get(("Ljavax/crypto/Cipher;", "getInstance"), []))
    # Check stronger/more specific weak literals first so "AES/ECB/..." beats bare "AES".
    sorted_literals = sorted(
        string_callers.items(),
        key=lambda kv: (
            0 if any(weak in kv[0].upper() for weak in ("/ECB/", "DES", "RC4", "ARC4")) else 1,
            -len(kv[0]),
            kv[0],
        ),
    )
    for literal, lit_callers in sorted_literals:
        upper_lit = literal.upper()
        matched_methods = cipher_callers & lit_callers
        for caller in sorted(matched_methods)[:5]:
            is_weak_algo = any(weak in upper_lit for weak in ("/ECB/", "DES", "RC4", "ARC4"))
            if is_weak_algo or upper_lit == "AES":
                is_ecb_or_broken = upper_lit != "AES"
                add_api_finding(
                    rule_id="androguard.dex.weak_cipher",
                    title=f"Potentially weak Cipher transformation ({literal})",
                    description=(
                        f"Cipher.getInstance appears alongside string literal '{literal}', "
                        "indicating ECB mode or an obsolete cipher if passed to that call."
                    ),
                    severity=Severity.HIGH if is_ecb_or_broken else Severity.MEDIUM,
                    confidence=Confidence.HIGH if is_ecb_or_broken else Confidence.MEDIUM,
                    masvs="MASVS-CRYPTO-1",
                    api_sig="Ljavax/crypto/Cipher;->getInstance",
                    caller=caller,
                    extra_evidence=f"string literal={literal!r}",
                    references=("OWASP MASVS-CRYPTO-1", "CWE-327"),
                    recommendation="Use AES/GCM/NoPadding or ChaCha20-Poly1305 with random IVs.",
                )

    digest_callers = set(api_callers.get(("Ljava/security/MessageDigest;", "getInstance"), []))
    for literal, lit_callers in string_callers.items():
        upper_lit = literal.upper()
        if upper_lit in {"MD5", "SHA-1", "SHA1"}:
            for caller in sorted(digest_callers & lit_callers)[:5]:
                add_api_finding(
                    rule_id="androguard.dex.weak_hash",
                    title=f"Legacy digest algorithm indicator ({literal})",
                    description=(
                        f"MessageDigest.getInstance appears with '{literal}' in the same method. "
                        "Verify it is not used for security-sensitive hashing or signatures."
                    ),
                    severity=Severity.MEDIUM,
                    confidence=Confidence.MEDIUM,
                    masvs="MASVS-CRYPTO-1",
                    api_sig="Ljava/security/MessageDigest;->getInstance",
                    caller=caller,
                    extra_evidence=f"string literal={literal!r}",
                    verification_status="needs_manual_review",
                    references=("OWASP MASVS-CRYPTO-1", "CWE-328"),
                    recommendation="Use SHA-256 or stronger for cryptographic digests.",
                )

    # 3. TLS validation bypass / custom TrustManager indicators
    for caller in api_callers.get(("Landroid/webkit/SslErrorHandler;", "proceed"), [])[:5]:
        add_api_finding(
            rule_id="androguard.dex.webview_ssl_proceed",
            title="WebView SslErrorHandler.proceed() bypasses TLS certificate errors",
            description=(
                "Calling SslErrorHandler.proceed() overrides SSL/TLS certificate validation "
                "errors inside a WebView."
            ),
            severity=Severity.HIGH,
            confidence=Confidence.MEDIUM,
            masvs="MASVS-NETWORK-1",
            api_sig="Landroid/webkit/SslErrorHandler;->proceed",
            caller=caller,
            verification_status="needs_manual_review",
            references=("OWASP MASVS-NETWORK-1", "CWE-295"),
            recommendation="Cancel WebView requests on SSL errors instead of calling proceed().",
        )

    # 4. Dynamic code loading indicators
    for cls_name, meth_name in (
        ("Ldalvik/system/DexClassLoader;", "<init>"),
        ("Ldalvik/system/InMemoryDexClassLoader;", "<init>"),
        ("Ljava/lang/System;", "load"),
    ):
        for caller in api_callers.get((cls_name, meth_name), [])[:5]:
            add_api_finding(
                rule_id="androguard.dex.dynamic_code_loading",
                title=f"Dynamic code loading API ({cls_name.split('/')[-1].rstrip(';')})",
                description=(
                    f"The application references {cls_name}->{meth_name}. Dynamic code loading "
                    "should be verified for signature integrity and necessity."
                ),
                severity=Severity.MEDIUM,
                confidence=Confidence.MEDIUM,
                masvs="MASVS-RESILIENCE-1",
                api_sig=f"{cls_name}->{meth_name}",
                caller=caller,
                verification_status="needs_manual_review",
                references=("OWASP MASVS-RESILIENCE-1", "CWE-494"),
                recommendation=(
                    "Load dynamic modules only from integrity-verified app-private paths."
                ),
            )

    internal_methods = sum(1 for _ in analysis.get_internal_methods())
    internal_classes = len(list(analysis.get_internal_classes()))
    return DexAnalysisOutput(
        findings=findings,
        permission_api_refs={k: sorted(v) for k, v in permission_refs.items()},
        stats={
            "internal_classes": internal_classes,
            "internal_methods": internal_methods,
            "android_api_references": external_api_count,
            "dex_findings": len(findings),
        },
    )
