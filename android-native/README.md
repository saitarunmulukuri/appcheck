# PayShield Android

The Android package bundles the existing PayShield interface from `frontend/` and opens it locally. The Overview, Scan History, Apps, Transaction Evidence, Fraud Rules and Settings screens use the same frontend and API as the web workspace. Native Android pickers are available on Analyse an APK.

- **Installed apps** shows apps visible to Android in the current profile. Search by app name, package or version, then scan one or several authorised DIVA, InsecureBankv2 or OVAA builds. The list, icons and package metadata are read on the device.
- PayShield streams each installed standalone APK to the existing scan pipeline when selected. Split installations need an authorised standalone APK from **Upload APK**. The app requests no broad package visibility or storage permission.
- **Upload APK** remains available on Android and in the browser. Android uses the system document picker. Both sources use the same MobSF findings and report screens.
- Enter the PayShield access key in Settings. The Android field stays masked. Keys belong to the selected API origin, and the APK contains no key.

## Build from PowerShell

Use JDK 17, Android SDK Platform 35, and the frontend dependencies installed with `npm ci` from `frontend/`. Set `JAVA_HOME` and `ANDROID_HOME` to the local installations, then run this from `android-native/`.

```powershell
.\gradlew.bat assembleDebug lintDebug
```

The signed test APK is `app/build/outputs/apk/debug/app-debug.apk`. It requires Android 11 or later and updates the earlier `com.payshield.nativeapp` build when signed with the same key.

## Run a real APK scan over USB

Start the PayShield API and MobSF using the local setup in the project README. With an authorised Android device connected, forward the phone's local API port.

```powershell
& "$env:ANDROID_HOME/platform-tools/adb.exe" reverse tcp:8010 tcp:8010
```

In PayShield, open **Settings**, choose **Use USB scanner**, and enter the local PayShield API key. Select an authorised test APK and start analysis. Only the API communicates with MobSF.

The hosted API supports the existing remote workspace. Its MobSF readiness check currently reports unavailable, so remote APK scans require a private hosted scanner. A production rollout also needs tester-specific authentication and release signing.
