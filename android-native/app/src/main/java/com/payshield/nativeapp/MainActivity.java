package com.payshield.nativeapp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

public final class MainActivity extends Activity {
    private static final int APK_PICKER = 1;
    private static final int DOCUMENT_PICKER = 2;
    private static final int APK_LIMIT = 300 * 1024 * 1024;
    private static final String USB_ORIGIN = "http://127.0.0.1:8010";
    private static final String CONNECTION_MODE = "usb-connection";
    private static final String CUSTOM_ORIGIN = "custom-origin";
    private static final String ORIGIN_PATTERN =
        "^(https://[a-zA-Z0-9.-]+(:[0-9]+)?|http://127\\.0\\.0\\.1:[0-9]+)$";
    private String origin;
    private static final String UI_PATH = "/mobile/";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicReference<StagedApk> selected = new AtomicReference<>();
    private WebView view;
    private InstalledPackages installed;
    private JavaScriptReplyProxy apkReply;
    private String inspection;
    private ValueCallback<Uri[]> documentReply;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        origin = resolveOrigin();
        view = new WebView(this);
        installed = new InstalledPackages(getPackageManager(), getPackageName());
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            new AlertDialog.Builder(this).setTitle("Update Android System WebView")
                .setMessage("AppCheck requires a current Android System WebView to open its Android pickers.")
                .setPositiveButton("Close", (dialog, result) -> finish()).show();
            return;
        }
        getWindow().setDecorFitsSystemWindows(false);
        android.widget.FrameLayout container = new android.widget.FrameLayout(this);
        container.setBackgroundColor(android.graphics.Color.WHITE);
        container.addView(view, new android.widget.FrameLayout.LayoutParams(-1, -1));
        container.setOnApplyWindowInsetsListener((content, insets) -> {
            android.graphics.Insets safe = insets.getInsets(
                WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            content.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
        view.setBackgroundColor(android.graphics.Color.WHITE);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        view.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .setDomain(Uri.parse(origin).getAuthority())
            .setHttpAllowed(origin.startsWith("http://"))
            .addPathHandler(UI_PATH, new WebViewAssetLoader.AssetsPathHandler(this))
            .build();
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                return !request.isForMainFrame() || !trusted(request.getUrl())
                    || !request.getUrl().getPath().startsWith(UI_PATH);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!trusted(url)) return missing();
                String path = url.getPath();
                if (path == null) return missing();
                if (path.startsWith(UI_PATH)) {
                    WebResourceResponse result = assets.shouldInterceptRequest(url);
                    if (result == null) return missing();
                    if (path.endsWith("index.html")) {
                        result.setResponseHeaders(Map.of("Content-Security-Policy",
                            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
                                + "img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"));
                    }
                    return result;
                }
                if (request.isForMainFrame()) return missing();
                if (path.startsWith("/apk-selection/") && "GET".equals(request.getMethod())) {
                    return serveSelectedApk(path);
                }
                if (path.startsWith(InstalledPackages.ICON_PATH) && "GET".equals(request.getMethod())) {
                    return serveIcon(path.substring(InstalledPackages.ICON_PATH.length()));
                }
                if (path.startsWith("/api/v1/")) return null;
                if ("/health/live".equals(path) || "/health/ready".equals(path)) {
                    return origin.startsWith("http://") ? null : publicHealth(path);
                }
                return missing();
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback,
                FileChooserParams params) {
                if (documentReply != null || apkReply != null) {
                    callback.onReceiveValue(null);
                    return true;
                }
                documentReply = callback;
                String[] accepted = params.getAcceptTypes();
                openDocument(DOCUMENT_PICKER, accepted.length == 1 && accepted[0].contains("/")
                    ? accepted[0] : "*/*");
                return true;
            }
        });
        WebViewCompat.addWebMessageListener(view, "AppCheckAndroid", Set.of(origin),
            (webView, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !trusted(sourceOrigin)) return;
                String command = message.getData();
                if ("print".equals(command)) {
                    PrintManager printer = getSystemService(PrintManager.class);
                    printer.print("AppCheck report", view.createPrintDocumentAdapter("AppCheck report"), null);
                } else if ("use-usb".equals(command) || "use-hosted".equals(command)) {
                    getPreferences(MODE_PRIVATE).edit().putBoolean(CONNECTION_MODE, "use-usb".equals(command)).apply();
                    recreate();
                } else if (command != null && command.startsWith("set-origin:")) {
                    String candidate = normalizeOrigin(command.substring("set-origin:".length()));
                    if (!isValidOrigin(candidate)) {
                        android.widget.Toast.makeText(this,
                            "Enter a valid HTTPS server URL (e.g. https://appcheck.example.com).",
                            android.widget.Toast.LENGTH_LONG).show();
                        return;
                    }
                    getPreferences(MODE_PRIVATE).edit()
                        .putString(CUSTOM_ORIGIN, candidate)
                        .putBoolean(CONNECTION_MODE, false)
                        .apply();
                    recreate();
                } else if (command != null && command.startsWith("permissions:")) {
                    worker.execute(() -> {
                        String response;
                        try {
                            response = installed.permissions(command.substring(12)).toString();
                        } catch (Exception unavailable) {
                            response = "{\"error\":\"App unavailable. Refresh your apps and try again.\"}";
                        }
                        String result = response;
                        runOnUiThread(() -> { if (!isDestroyed()) reply.postMessage(result); });
                    });
                } else if ("privacy".equals(command) || (command != null && command.startsWith("manage:"))) {
                    try {
                        startActivity("privacy".equals(command)
                            ? new Intent(android.provider.Settings.ACTION_PRIVACY_SETTINGS)
                            : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", command.substring(7), null)));
                    } catch (RuntimeException unavailable) {
                        android.widget.Toast.makeText(this, "Open Settings and select Privacy or Apps.",
                            android.widget.Toast.LENGTH_LONG).show();
                    }
                } else if ("list-apps".equals(command)) {
                    loadInstalledApps(reply);
                } else if ("files".equals(command) || "quick".equals(command) || "deep".equals(command)
                        || (command != null && command.startsWith("stage-app:"))) {
                    if (apkReply != null || documentReply != null) {
                        reply.postMessage("{\"error\":\"Close the other file picker first.\"}");
                        return;
                    }
                    apkReply = reply;
                    inspection = "quick".equals(command) || "deep".equals(command) ? command : null;
                    if (command.startsWith("stage-app:")) {
                        prepareInstalledApk(command.substring("stage-app:".length()));
                    } else {
                        openDocument(APK_PICKER, "application/vnd.android.package-archive");
                    }
                }
            });
        setContentView(container);
        if (state == null || !origin.equals(state.getString("origin")) || view.restoreState(state) == null) {
            view.loadUrl(origin + UI_PATH + "index.html");
        }
    }

    private String resolveOrigin() {
        android.content.SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        if (prefs.getBoolean(CONNECTION_MODE, false)) {
            return USB_ORIGIN;
        }
        String custom = normalizeOrigin(prefs.getString(CUSTOM_ORIGIN, ""));
        if (isValidOrigin(custom)) {
            return custom;
        }
        return BuildConfig.APPCHECK_ORIGIN;
    }

    private static String normalizeOrigin(String raw) {
        if (raw == null) return "";
        String value = raw.trim();
        while (value.endsWith("/")) {
            value = value.substring(0, value.length() - 1);
        }
        return value;
    }

    private static boolean isValidOrigin(String value) {
        return value != null && value.matches(ORIGIN_PATTERN);
    }

    private boolean trusted(Uri url) {
        Uri expected = Uri.parse(origin);
        return expected.getScheme().equals(url.getScheme()) && expected.getHost().equals(url.getHost())
            && normalPort(expected) == normalPort(url);
    }

    private static int normalPort(Uri url) {
        return url.getPort() != -1 ? url.getPort() : ("https".equals(url.getScheme()) ? 443 : 80);
    }

    private void loadInstalledApps(JavaScriptReplyProxy reply) {
        worker.execute(() -> {
            String message;
            try {
                message = new JSONObject().put("apps", installed.list()).toString();
            } catch (org.json.JSONException | RuntimeException error) {
                message = "{\"error\":\"Android could not list the visible apps.\"}";
            }
            String result = message;
            runOnUiThread(() -> {
                if (!isDestroyed()) reply.postMessage(result);
            });
        });
    }

    private void prepareInstalledApk(String packageName) {
        worker.execute(() -> {
            try {
                File archive = installed.selectedArchive(packageName);
                boolean split = installed.isSplitApk(packageName);
                if (archive.length() > APK_LIMIT) throw new IOException("The installed APK exceeds 300 MiB.");
                runOnUiThread(() -> finishSelection(packageName + ".apk", archive, null, false, split));
            } catch (IOException error) {
                result(null, null, error.getMessage());
            } catch (RuntimeException error) {
                result(null, null, "Android could not open the installed APK.");
            }
        });
    }

    private WebResourceResponse serveIcon(String packageName) {
        try {
            return new WebResourceResponse("image/png", null, 200, "OK",
                Map.of("Cache-Control", "private, max-age=300"),
                new ByteArrayInputStream(installed.icon(packageName)));
        } catch (PackageManager.NameNotFoundException | RuntimeException unavailable) {
            return missing();
        }
    }

    private void openDocument(int requestCode, String mime) {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType(mime), requestCode);
        } catch (ActivityNotFoundException error) {
            if (requestCode == APK_PICKER) finishSelection(null, null, "Android Files is unavailable.");
            else finishDocument(null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (requestCode == DOCUMENT_PICKER) {
            finishDocument(uri);
        } else if (requestCode == APK_PICKER && apkReply != null) {
            if (uri == null) {
                finishSelection(null, null, null);
                return;
            }
            Uri selectedUri = uri;
            worker.execute(() -> {
                try (android.database.Cursor row = getContentResolver().query(selectedUri,
                    new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    String name = row != null && row.moveToFirst() ? row.getString(0) : null;
                    if (name == null || !name.toLowerCase(Locale.ROOT).endsWith(".apk")) {
                        result(null, null, "Select a file with an .apk extension.");
                        return;
                    }
                    stageOnWorker(name, () -> getContentResolver().openInputStream(selectedUri));
                } catch (RuntimeException error) {
                    result(null, null, "Android could not open the selected file.");
                }
            });
        }
    }

    private void finishDocument(Uri uri) {
        if (documentReply == null) return;
        ValueCallback<Uri[]> callback = documentReply;
        documentReply = null;
        callback.onReceiveValue(uri == null ? null : new Uri[] {uri});
    }

    private void stageOnWorker(String name, InputOpener source) {
        File file = null;
        try {
            file = File.createTempFile("appcheck-selection-", ".apk", getCacheDir());
            try (InputStream stream = source.open(); FileOutputStream output = new FileOutputStream(file)) {
                if (stream == null) throw new IOException("Android could not open the selected APK.");
                byte[] buffer = new byte[32768];
                int total = 0;
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    total += count;
                    if (total > APK_LIMIT) throw new IOException("The APK exceeds the 300 MiB upload limit.");
                    if (Thread.currentThread().isInterrupted()) return;
                    output.write(buffer, 0, count);
                }
            }
            if (inspection != null) {
                String report = LocalReview.read(getPackageManager(), file, name, inspection);
                runOnUiThread(() -> {
                    if (apkReply != null && !isDestroyed()) apkReply.postMessage(report);
                    apkReply = null;
                    inspection = null;
                });
                return;
            }
            result(name, file, null);
            file = null;
        } catch (IOException error) {
            result(null, null, error.getMessage());
        } catch (RuntimeException error) {
            result(null, null, "Android could not validate the selected APK.");
        } finally {
            if (file != null) file.delete();
        }
    }

    private void result(String name, File file, String error) {
        runOnUiThread(() -> finishSelection(name, file, error, true));
    }

    private void finishSelection(String name, File file, String error) {
        finishSelection(name, file, error, true);
    }

    private void finishSelection(String name, File file, String error, boolean temporary) {
        finishSelection(name, file, error, temporary, false);
    }

    private void finishSelection(String name, File file, String error, boolean temporary, boolean splitApk) {
        if (apkReply == null || isDestroyed()) {
            if (file != null && temporary) file.delete();
            return;
        }
        JSONObject message = new JSONObject();
        try {
            if (file != null) {
                String path = "/apk-selection/" + UUID.randomUUID();
                discard(selected.getAndSet(new StagedApk(path, file, temporary)));
                message.put("path", path);
                message.put("name", name);
                if (splitApk) message.put("splitApk", true);
            }
            if (error != null) message.put("error", error);
            apkReply.postMessage(message.toString());
        } catch (org.json.JSONException badMessage) {
            throw new IllegalStateException(badMessage);
        } finally {
            apkReply = null;
            inspection = null;
        }
    }

    private WebResourceResponse serveSelectedApk(String path) {
        StagedApk apk = selected.get();
        if (apk == null || !apk.path.equals(path) || !selected.compareAndSet(apk, null)) return missing();
        try {
            InputStream bytes = new FileInputStream(apk.file);
            return new WebResourceResponse("application/vnd.android.package-archive", null, 200, "OK",
                Map.of("Cache-Control", "no-store"), bytes);
        } catch (IOException error) {
            return missing();
        } finally {
            discard(apk);
        }
    }

    private static WebResourceResponse publicHealth(String path) {
        if (BuildConfig.APPCHECK_API_ORIGIN.isEmpty()) return null;
        HttpURLConnection upstream = null;
        try {
            upstream = (HttpURLConnection) new URL(BuildConfig.APPCHECK_API_ORIGIN + path).openConnection();
            upstream.setInstanceFollowRedirects(false);
            upstream.setConnectTimeout(8000);
            upstream.setReadTimeout(8000);
            int status = upstream.getResponseCode();
            if (status != 200 && status != 503) return missing();
            try (InputStream stream = status == 200 ? upstream.getInputStream() : upstream.getErrorStream()) {
                byte[] bytes = stream == null ? new byte[0] : readHealth(stream);
                return new WebResourceResponse("application/json", "UTF-8", status,
                    status == 200 ? "OK" : "Service Unavailable", Map.of("Cache-Control", "no-store"),
                    new ByteArrayInputStream(bytes));
            }
        } catch (IOException error) {
            return missing();
        } finally {
            if (upstream != null) upstream.disconnect();
        }
    }

    private static byte[] readHealth(InputStream stream) throws IOException {
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[2048];
        int count;
        while ((count = stream.read(buffer)) != -1) {
            if (output.size() + count > 8192) throw new IOException("Health response too large.");
            output.write(buffer, 0, count);
        }
        return output.toByteArray();
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Map.of("Cache-Control", "no-store"), new ByteArrayInputStream(new byte[0]));
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("origin", origin);
        view.saveState(state);
    }

    @Override
    public void onBackPressed() {
        if (view.canGoBack()) view.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        discard(selected.getAndSet(null));
        finishDocument(null);
        apkReply = null;
        view.destroy();
        super.onDestroy();
    }

    private static void discard(StagedApk apk) {
        if (apk != null && apk.temporary) apk.file.delete();
    }

    private record StagedApk(String path, File file, boolean temporary) {}

    private interface InputOpener {
        InputStream open() throws IOException;
    }
}


