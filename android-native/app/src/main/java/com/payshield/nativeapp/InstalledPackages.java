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
            json.put("icon", ICON_PATH + Uri.encode(app.packageName) + "?updated=" + app.lastUpdateTime);
            if (reason != null) json.put("unavailableReason", reason);
            result.put(json);
        }
        return result;
    }

    File selectedArchive(String name) throws IOException {
        if (!TEST_PACKAGES.contains(name)) {
            throw new IOException("Choose an authorised DIVA, InsecureBankv2 or OVAA test app.");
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

    private static String unavailableReason(ApplicationInfo app) {
        if (!TEST_PACKAGES.contains(app.packageName)) return "Outside the authorised test set.";
        if (app.splitSourceDirs != null && app.splitSourceDirs.length > 0) {
            return "Installed as split APKs. Use an authorised standalone build.";
        }
        return null;
    }
}
