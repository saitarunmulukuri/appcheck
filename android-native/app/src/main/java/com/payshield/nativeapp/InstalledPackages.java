package com.payshield.nativeapp;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.text.Collator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class InstalledPackages {
    private static final Set<String> TEST_PACKAGES = Set.of(
        "jakhar.aseem.diva", "com.android.insecurebankv2", "oversecured.ovaa"
    );
    static final String ICON_PATH = "/installed-icon/";
    private final PackageManager packages;
    private final String ownPackage;

    InstalledPackages(PackageManager packages, String ownPackage) {
        this.packages = packages;
        this.ownPackage = ownPackage;
    }

    JSONArray list() throws JSONException {
        Set<String> launchable = new HashSet<>(TEST_PACKAGES);
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo entry : packages.queryIntentActivities(launcher, 0)) {
            launchable.add(entry.activityInfo.packageName);
        }
        Collator collator = Collator.getInstance();
        List<NamedPackage> visible = packages.getInstalledPackages(0).stream()
            .filter(app -> !ownPackage.equals(app.packageName) && launchable.contains(app.packageName))
            .filter(app -> app.applicationInfo != null)
            .map(app -> new NamedPackage(app, label(app)))
            .sorted((first, second) -> {
                int order = collator.compare(first.name, second.name);
                return order == 0 ? first.info.packageName.compareTo(second.info.packageName) : order;
            })
            .collect(java.util.stream.Collectors.toList());

        JSONArray result = new JSONArray();
        for (NamedPackage named : visible) {
            PackageInfo app = named.info;
            JSONObject json = new JSONObject();
            String reason = unavailableReason(app.applicationInfo);
            json.put("label", named.name);
            json.put("package", app.packageName);
            json.put("versionName", app.versionName == null ? "" : app.versionName);
            json.put("versionCode", Long.toString(app.getLongVersionCode()));
            json.put("targetSdk", app.applicationInfo.targetSdkVersion);
            json.put("systemApp", (app.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
            json.put("splitApk", isSplit(app.applicationInfo));
            json.put("sizeBytes", apkSize(app.applicationInfo));
            json.put("icon", ICON_PATH + Uri.encode(app.packageName) + "?updated=" + app.lastUpdateTime);
            if (reason != null) json.put("unavailableReason", reason);
            result.put(json);
        }
        return result;
    }

    JSONObject permissions(String name) throws PackageManager.NameNotFoundException, JSONException {
        PackageInfo app = packages.getPackageInfo(name, PackageManager.GET_PERMISSIONS);
        JSONObject access = new JSONObject();
        if (app.requestedPermissions != null) {
            for (int i = 0; i < app.requestedPermissions.length; i++) {
                String key = app.requestedPermissions[i];
                if (key.startsWith("android.permission.")) {
                    access.put(key.substring(19), packages.checkPermission(key, name)
                        == PackageManager.PERMISSION_GRANTED);
                }
            }
        }
        return new JSONObject().put("pkg", name).put("name", label(app))
            .put("mode", "installed").put("version", app.versionName == null ? "" : app.versionName)
            .put("code", Long.toString(app.getLongVersionCode())).put("access", access)
            .put("permissions", access.length() == 0 ? new JSONArray() : access.names())
            .put("time", System.currentTimeMillis()).put("sdk", android.os.Build.VERSION.SDK_INT)
            .put("min", app.applicationInfo.minSdkVersion).put("target", app.applicationInfo.targetSdkVersion);
    }

    File selectedArchive(String name) throws IOException {
        if (name == null || name.length() > 255 || !name.matches("[a-zA-Z0-9_.]+")
            || ownPackage.equals(name)) {
            throw new IOException("Invalid package name selected.");
        }
        try {
            ApplicationInfo app = packages.getApplicationInfo(name, 0);
            String reason = unavailableReason(app);
            if (reason != null) throw new IOException(reason);

            File archive = new File(app.sourceDir);
            if (!archive.isFile() || !archive.canRead()) {
                throw new IOException("Android could not read the installed APK.");
            }
            return archive;
        } catch (PackageManager.NameNotFoundException gone) {
            throw new IOException("This app is no longer installed. Refresh the list.");
        }
    }

    byte[] icon(String name) throws PackageManager.NameNotFoundException {
        if (name.length() > 255 || !name.matches("[a-zA-Z0-9_.]+")) {
            throw new PackageManager.NameNotFoundException();
        }
        Drawable drawable = packages.getApplicationIcon(name).mutate();
        Bitmap image = Bitmap.createBitmap(72, 72, Bitmap.Config.ARGB_8888);
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            drawable.setBounds(0, 0, 72, 72);
            drawable.draw(new Canvas(image));
            image.compress(Bitmap.CompressFormat.PNG, 100, output);
            return output.toByteArray();
        } catch (IOException impossible) {
            throw new IllegalStateException(impossible);
        } finally {
            image.recycle();
        }
    }

    private record NamedPackage(PackageInfo info, String name) {}

    private String label(PackageInfo info) {
        return packages.getApplicationLabel(info.applicationInfo).toString();
    }

    boolean isSplitApk(String name) {
        try {
            return isSplit(packages.getApplicationInfo(name, 0));
        } catch (PackageManager.NameNotFoundException gone) {
            return false;
        }
    }

    private static boolean isSplit(ApplicationInfo app) {
        return app.splitSourceDirs != null && app.splitSourceDirs.length > 0;
    }

    private static long apkSize(ApplicationInfo app) {
        if (app.sourceDir == null) return 0L;
        File base = new File(app.sourceDir);
        return base.isFile() ? Math.max(0L, base.length()) : 0L;
    }

    private static String unavailableReason(ApplicationInfo app) {
        return null;
    }
}
