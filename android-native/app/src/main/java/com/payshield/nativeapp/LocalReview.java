package com.payshield.nativeapp;

import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.security.MessageDigest;
import java.util.zip.ZipFile;

final class LocalReview {
    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(String.format("%02x", b & 255));
        return out.toString();
    }

    static String read(PackageManager pm, File file, String name, String mode) throws IOException {
        boolean deep = mode.equals("deep");
        try (ZipFile zip = new ZipFile(file); InputStream in = new FileInputStream(file)) {
            if (zip.size() > 50000 || zip.getEntry("AndroidManifest.xml") == null)
                throw new IOException("Unsupported package structure.");
            int flags = PackageManager.GET_PERMISSIONS;
            if (deep) flags |= PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_ACTIVITIES
                | PackageManager.GET_SERVICES | PackageManager.GET_RECEIVERS | PackageManager.GET_PROVIDERS;
            PackageInfo p = pm.getPackageArchiveInfo(file.getPath(), flags);
            if (p == null || p.applicationInfo == null) throw new IOException("Android could not parse this APK.");
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[65536];
            int n;
            while ((n = in.read(buffer)) != -1) digest.update(buffer, 0, n);
            JSONArray permissions = new JSONArray();
            if (p.requestedPermissions != null) for (String key : p.requestedPermissions)
                if (key.startsWith("android.permission.")) permissions.put(key.substring(19));
            JSONObject data = new JSONObject().put("mode", mode).put("name", name)
                .put("pkg", p.packageName).put("version", p.versionName == null ? "" : p.versionName)
                .put("code", Long.toString(p.getLongVersionCode())).put("min", p.applicationInfo.minSdkVersion)
                .put("target", p.applicationInfo.targetSdkVersion).put("permissions", permissions)
                .put("hash", hex(digest.digest())).put("time", System.currentTimeMillis());
            if (deep) {
                JSONArray signers = new JSONArray();
                if (p.signingInfo != null) for (Signature s : p.signingInfo.getApkContentsSigners())
                    signers.put(hex(digest.digest(s.toByteArray())));
                data.put("signers", signers).put("components", new JSONObject()
                    .put("Activities", p.activities == null ? 0 : p.activities.length)
                    .put("Services", p.services == null ? 0 : p.services.length)
                    .put("Receivers", p.receivers == null ? 0 : p.receivers.length)
                    .put("Providers", p.providers == null ? 0 : p.providers.length));
            }
            return data.toString();
        } catch (Exception e) {
            throw new IOException("Cannot inspect this APK. Select a valid standalone Android package.", e);
        }
    }
}
