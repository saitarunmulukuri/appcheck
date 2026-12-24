from dataclasses import dataclass, field

from app.models.finding import Finding


@dataclass(frozen=True)
class SecurityRule:
    """One Android security-assessment rule mapped to OWASP MASVS.

    Matching is deliberately conservative: a rule is triggered only by a
    normalised finding whose category and title text match its evidence spec.
    Rules static analysis cannot verify automatically are marked
    ``manual_review`` and never trigger.
    """

    id: str
    title: str
    masvs: str
    support: str  # supported / partial / manual_review
    categories: tuple[str, ...] = field(default_factory=tuple)
    keywords: tuple[str, ...] = field(default_factory=tuple)

    def matches(self, finding: Finding) -> bool:
        if self.support == "manual_review":
            return False
        if self.categories and finding.category not in self.categories:
            return False
        if self.keywords:
            title = finding.title.lower()
            return any(keyword in title for keyword in self.keywords)
        return bool(self.categories)


SECURITY_RULES: tuple[SecurityRule, ...] = (
    SecurityRule(
        id="cleartext_traffic",
        title="Cleartext traffic allowed",
        masvs="MASVS-NETWORK-1",
        support="supported",
        keywords=("cleartext", "clear text"),
    ),
    SecurityRule(
        id="debuggable_build",
        title="Debuggable build",
        masvs="MASVS-RESILIENCE-2",
        support="supported",
        keywords=("debuggable",),
    ),
    SecurityRule(
        id="allow_backup",
        title="Application backup enabled",
        masvs="MASVS-STORAGE-1",
        support="supported",
        keywords=("allowbackup", "backed up", "backup"),
    ),
    SecurityRule(
        id="exported_components",
        title="Exported application components",
        masvs="MASVS-PLATFORM-1",
        support="supported",
        keywords=("not protected", "exported"),
    ),
    SecurityRule(
        id="sms_permissions",
        title="SMS permissions",
        masvs="MASVS-PLATFORM-3",
        support="supported",
        keywords=("send_sms", "read_sms", "receive_sms"),
    ),
    SecurityRule(
        id="overlay_permission",
        title="Overlay permission abuse indicators",
        masvs="MASVS-PLATFORM-3",
        support="partial",
        keywords=("system_alert_window", "overlay"),
    ),
    SecurityRule(
        id="hardcoded_secrets",
        title="Hardcoded secrets",
        masvs="MASVS-STORAGE-1",
        support="partial",
        categories=("secrets",),
    ),
    SecurityRule(
        id="webview_issues",
        title="WebView configuration issues",
        masvs="MASVS-PLATFORM-2",
        support="supported",
        categories=("code",),
        keywords=("webview",),
    ),
    SecurityRule(
        id="weak_crypto",
        title="Weak cryptography indicators",
        masvs="MASVS-CRYPTO-1",
        support="partial",
        categories=("code",),
        keywords=("ecb", "des", "md5", "sha1", "random", "cipher"),
    ),
    SecurityRule(
        id="certificate_pinning",
        title="Certificate pinning",
        masvs="MASVS-NETWORK-2",
        support="manual_review",
    ),
    SecurityRule(
        id="trackers",
        title="Third-party trackers",
        masvs="MASVS-PRIVACY-1",
        support="partial",
        categories=("trackers",),
    ),
    SecurityRule(
        id="tamper_resistance",
        title="Tamper-resistance indicators",
        masvs="MASVS-RESILIENCE-1",
        support="partial",
        keywords=("debug certificate",),
    ),
)
