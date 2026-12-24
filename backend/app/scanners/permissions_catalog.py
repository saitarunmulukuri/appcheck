from app.scanners.base import PermissionObservation

# Documented Android privacy & dangerous permission guidance table.
# Declarations alone are strictly informational and never imply malware or runtime access.
PERMISSION_CATALOG: dict[str, tuple[bool, str, str]] = {
    "android.permission.READ_CALL_LOG": (
        True,
        "Reads device call log history (numbers, timestamps, duration).",
        "Verify explicit user-initiated feature need; avoid passive call log collection.",
    ),
    "android.permission.READ_CONTACTS": (
        True,
        "Reads user contacts stored on the device.",
        "Confirm user disclosure and limit contact access to explicit user actions.",
    ),
    "android.permission.READ_SMS": (
        True,
        "Reads SMS messages stored on the device.",
        "Use OS SMS Retriever API where possible instead of broad SMS read access.",
    ),
    "android.permission.RECEIVE_SMS": (
        True,
        "Intercepts or monitors incoming SMS messages.",
        "Confirm legitimate requirement and migrate OTP flows to SMS Retriever API.",
    ),
    "android.permission.SEND_SMS": (
        True,
        "Sends SMS messages, potentially incurring carrier charges.",
        "Ensure clear user confirmation before triggering any SMS send flow.",
    ),
    "android.permission.CAMERA": (
        True,
        "Captures photos or video via the device camera.",
        "Ensure camera capture only starts on explicit user interaction.",
    ),
    "android.permission.RECORD_AUDIO": (
        True,
        "Records audio through the device microphone.",
        "Verify microphone access has clear UI indicators and user consent.",
    ),
    "android.permission.ACCESS_FINE_LOCATION": (
        True,
        "Accesses precise GPS/Wi-Fi device location.",
        "Prefer coarse or one-time location if precise coordinates are not needed.",
    ),
    "android.permission.ACCESS_COARSE_LOCATION": (
        True,
        "Accesses approximate network-derived device location.",
        "Confirm location usage aligns with user-visible functionality.",
    ),
    "android.permission.ACCESS_BACKGROUND_LOCATION": (
        True,
        "Accesses location while the app is not in the foreground.",
        "Restrict background location unless essential and explicitly disclosed.",
    ),
    "android.permission.READ_MEDIA_IMAGES": (
        True,
        "Reads photos from shared external storage (Android 13+ scoped media).",
        "Prefer Android Photo Picker when only user-selected images are needed.",
    ),
    "android.permission.READ_MEDIA_VIDEO": (
        True,
        "Reads videos from shared external storage (Android 13+ scoped media).",
        "Prefer Android Photo Picker when only user-selected video is needed.",
    ),
    "android.permission.READ_MEDIA_AUDIO": (
        True,
        "Reads audio files from shared external storage (Android 13+).",
        "Limit access to user-selected files via Storage Access Framework.",
    ),
    "android.permission.READ_MEDIA_VISUAL_USER_SELECTED": (
        True,
        "Requests re-selectable scoped visual media access on Android 14+.",
        "Verify fallback UX cleanly handles partial user-selected media grants.",
    ),
    "android.permission.READ_EXTERNAL_STORAGE": (
        True,
        "Legacy broad read access across shared storage.",
        "Migrate to scoped storage, Photo Picker, or READ_MEDIA_* with maxSdkVersion=32.",
    ),
    "android.permission.WRITE_EXTERNAL_STORAGE": (
        True,
        "Legacy broad write access to shared external storage.",
        "Use app-private storage or MediaStore APIs instead of global write permission.",
    ),
    "android.permission.SYSTEM_ALERT_WINDOW": (
        True,
        "Draws overlays on top of other applications.",
        "Ensure overlay windows are essential; review for tapjacking/phishing exposure.",
    ),
    "android.permission.READ_PHONE_STATE": (
        True,
        "Reads cellular network, phone status, and device identifiers on older APIs.",
        "Avoid reading persistent hardware IDs; scope checks to connectivity state.",
    ),
    "android.permission.QUERY_ALL_PACKAGES": (
        True,
        "Queries the list of all installed applications on the device.",
        "Replace with targeted <queries> package declarations when possible.",
    ),
    "android.permission.REQUEST_INSTALL_PACKAGES": (
        True,
        "Requests installation of external APK packages.",
        "Review package installation flows for source integrity and user consent.",
    ),
    "android.permission.INTERNET": (
        False,
        "Opens network sockets.",
        "Ensure all network traffic uses TLS and validated certificates.",
    ),
}

# Android API class/method markers linked to permission domains for static cross-referencing.
PERMISSION_API_MARKERS: dict[str, tuple[str, ...]] = {
    "android.permission.READ_CALL_LOG": ("android/provider/CallLog",),
    "android.permission.READ_CONTACTS": ("android/provider/ContactsContract",),
    "android.permission.READ_SMS": (
        "android/provider/Telephony$Sms",
        "android/telephony/SmsMessage",
    ),
    "android.permission.RECEIVE_SMS": ("android/telephony/SmsMessage",),
    "android.permission.SEND_SMS": ("android/telephony/SmsManager;->send",),
    "android.permission.CAMERA": (
        "android/hardware/Camera;",
        "android/hardware/camera2/CameraManager",
    ),
    "android.permission.RECORD_AUDIO": (
        "android/media/AudioRecord",
        "android/media/MediaRecorder",
    ),
    "android.permission.ACCESS_FINE_LOCATION": (
        "android/location/LocationManager",
        "com/google/android/gms/location/FusedLocationProviderClient",
    ),
    "android.permission.ACCESS_COARSE_LOCATION": (
        "android/location/LocationManager",
        "com/google/android/gms/location/FusedLocationProviderClient",
    ),
    "android.permission.READ_MEDIA_IMAGES": ("android/provider/MediaStore$Images",),
    "android.permission.READ_MEDIA_VIDEO": ("android/provider/MediaStore$Video",),
    "android.permission.READ_MEDIA_AUDIO": ("android/provider/MediaStore$Audio",),
    "android.permission.READ_EXTERNAL_STORAGE": (
        "android/os/Environment;->getExternalStorage",
        "android/provider/MediaStore",
    ),
    "android.permission.WRITE_EXTERNAL_STORAGE": (
        "android/os/Environment;->getExternalStorage",
        "android/provider/MediaStore",
    ),
    "android.permission.READ_PHONE_STATE": ("android/telephony/TelephonyManager",),
    "android.permission.QUERY_ALL_PACKAGES": (
        "android/content/pm/PackageManager;->getInstalledApplications",
        "android/content/pm/PackageManager;->getInstalledPackages",
    ),
}


def build_permission_observation(
    name: str,
    *,
    declared: bool = True,
    mobsf_status: str | None = None,
    mobsf_description: str | None = None,
    api_usage_detected: bool = False,
    code_evidence: str | None = None,
    source_engines: tuple[str, ...] = (),
) -> PermissionObservation:
    """Create an informational permission record without raising risk severity."""
    catalog_entry = PERMISSION_CATALOG.get(name)
    is_dangerous = (mobsf_status or "").lower() == "dangerous"
    if catalog_entry is not None:
        sensitive, purpose, action = catalog_entry
    else:
        sensitive = is_dangerous or (
            name.startswith("android.permission.")
            and any(
                token in name
                for token in (
                    "SMS",
                    "CONTACT",
                    "LOCATION",
                    "CAMERA",
                    "AUDIO",
                    "STORAGE",
                    "CALL",
                    "MEDIA",
                )
            )
        )
        purpose = (mobsf_description or "").strip() or "Android permission declared in manifest."
        action = (
            "Review feature necessity and verify least-privilege scope."
            if sensitive
            else "No special action beyond normal manifest verification."
        )

    return PermissionObservation(
        name=name,
        declared=declared,
        granted=None,
        runtime_observed=False,
        sensitive=sensitive,
        purpose=purpose,
        api_usage_detected=api_usage_detected,
        code_evidence=code_evidence,
        recommended_action=action,
        source_engines=source_engines,
    )
