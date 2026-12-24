# AppCheck Android

The Android package bundles the AppCheck interface from `frontend/` and opens it locally. The Overview, Scan History, Apps, Installed Apps and Settings screens use the same frontend and API as the web workspace. Native Android pickers are available on Upload APK and Installed Apps.

- **Installed apps** shows apps visible to Android in the current profile. Search by app name, package or version, then scan eligible standalone builds (currently scoped to the authorised test set in `InstalledPackages.java`).
- AppCheck streams each selected standalone APK to the existing scan pipeline. Split installations need a standalone APK from **Upload APK**. The app requests no broad package visibility or storage permission.
- **Upload APK** remains available on Android and in the browser. Android uses the system document picker (`ACTION_OPEN_DOCUMENT`) and supports general `.apk` files. Both sources use the same MobSF findings and report screens.
- Enter the AppCheck access key in Settings. The Android field stays masked. Keys belong to the selected API origin, and the APK contains no key.

## Build from PowerShell

Use JDK 17, Android SDK Platform 35, and the frontend dependencies installed with `npm ci` from `frontend/`. Set `JAVA_HOME` and `ANDROID_HOME` to the local installations, then run this from `android-native/`:

```powershell
.\gradlew.bat assembleDebug lintDebug
```

Optional origin configuration (Gradle `-P` properties or environment variables):
- `appcheckOrigin` / `APPCHECK_ORIGIN`: WebView UI/API origin (defaults to `http://127.0.0.1:8010` for local development).
- `appcheckApiOrigin` / `APPCHECK_API_ORIGIN`: Optional HTTPS upstream health endpoint for hosted builds (empty by default).

The signed test APK is `app/build/outputs/apk/debug/app-debug.apk`. It requires Android 11 (API 30) or later and keeps `applicationId` `com.payshield.nativeapp` for upgrade compatibility until release signing and package renaming are scheduled.

## Run a real APK scan over USB

Start the AppCheck API and MobSF using the local setup in the project README. With an authorised Android device connected, forward the phone's local API port:

```powershell
& "$env:ANDROID_HOME/platform-tools/adb.exe" reverse tcp:8010 tcp:8010
```

In AppCheck, open **Settings**, choose **Use USB scanner**, and enter the local AppCheck API key. Select an authorised APK and start analysis. Only the backend API communicates with MobSF.
