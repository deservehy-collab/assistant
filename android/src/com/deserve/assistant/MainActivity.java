package com.deserve.assistant;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.local";
    private static final String APP_URL = "https://" + APP_HOST + "/index.html";
    private static final int REQ_LOCATION = 1;
    private static final int REQ_FILE = 2;
    private static final int REQ_NOTIF = 3;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private boolean locPending;
    private LocationListener locListener;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        }
        Notifications.ensureChannel(this);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFFFFFFFF);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebView.setWebContentsDebuggingEnabled(true);

        webView.addJavascriptInterface(new Bridge(), "PAApp");

        webView.clearCache(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) {
                    return serveAsset(uri.getPath());
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, true);
                } else {
                    geoCallback = callback;
                    geoOrigin = origin;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    }, REQ_LOCATION);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                // 用系统给的 intent（已带上 accept 过滤），不要包 createChooser，否则会被 Drive 之类接走
                Intent intent = params.createIntent();
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                open.addCategory(Intent.CATEGORY_OPENABLE);
                open.setType("*/*");
                if (params.getAcceptTypes() != null && params.getAcceptTypes().length > 0) {
                    open.putExtra(Intent.EXTRA_MIME_TYPES, params.getAcceptTypes());
                }
                if (intent == null || intent.resolveActivity(getPackageManager()) == null) intent = open;
                try {
                    startActivityForResult(intent, REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.loadUrl(APP_URL);
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private WebResourceResponse serveAsset(String path) {
        String clean = path == null ? "" : path;
        int q = clean.indexOf('?');
        if (q >= 0) clean = clean.substring(0, q);
        while (clean.startsWith("/")) clean = clean.substring(1);
        if (clean.isEmpty()) clean = "index.html";
        if (clean.contains("..")) return notFound();
        try {
            InputStream in = getAssets().open("www/" + clean);
            boolean text = clean.endsWith(".html") || clean.endsWith(".css") || clean.endsWith(".js")
                    || clean.endsWith(".json") || clean.endsWith(".svg");
            return new WebResourceResponse(mimeOf(clean), text ? "utf-8" : null,
                    200, "OK", noStore(), in);
        } catch (Exception e) {
            return notFound();
        }
    }

    private static HashMap<String, String> noStore() {
        HashMap<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store, max-age=0");
        headers.put("Pragma", "no-cache");
        return headers;
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                noStore(),
                new ByteArrayInputStream("Not Found".getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeOf(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".js")) return "application/javascript";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE) return;
        if (filePathCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null && data.getData() != null) {
            result = new Uri[]{data.getData()};
        }
        filePathCallback.onReceiveValue(result);
        filePathCallback = null;
    }

    private void requestNativeLocation() {
        if (!hasLocationPermission()) {
            locPending = true;
            requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            }, REQ_LOCATION);
            return;
        }
        fetchNativeLocation();
    }

    private void fetchNativeLocation() {
        final LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (lm == null) {
            replyLocation(null);
            return;
        }
        Location best = null;
        try {
            String[] cached = {LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER,
                    LocationManager.PASSIVE_PROVIDER};
            for (String p : cached) {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
        } catch (Exception ignored) {
        }
        if (best != null && System.currentTimeMillis() - best.getTime() < 10 * 60 * 1000L) {
            replyLocation(best);
            return;
        }

        final Location fallback = best;
        final boolean[] done = {false};
        stopNativeUpdates(lm);
        locListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location l) {
                if (done[0] || l == null) return;
                done[0] = true;
                stopNativeUpdates(lm);
                replyLocation(l);
            }

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {
            }

            @Override
            public void onProviderEnabled(String provider) {
            }

            @Override
            public void onProviderDisabled(String provider) {
            }
        };
        boolean requested = false;
        try {
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0,
                        locListener, Looper.getMainLooper());
                requested = true;
            }
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0,
                        locListener, Looper.getMainLooper());
                requested = true;
            }
        } catch (Exception ignored) {
        }
        if (!requested) {
            done[0] = true;
            stopNativeUpdates(lm);
            replyLocation(fallback);
            return;
        }
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (done[0]) return;
                done[0] = true;
                stopNativeUpdates(lm);
                replyLocation(fallback);
            }
        }, 9000);
    }

    private void stopNativeUpdates(LocationManager lm) {
        if (locListener == null) return;
        try {
            lm.removeUpdates(locListener);
        } catch (Exception ignored) {
        }
        locListener = null;
    }

    private void replyLocation(Location l) {
        final String js = l == null
                ? "window.__paLoc && window.__paLoc(null)"
                : String.format(Locale.US,
                        "window.__paLoc && window.__paLoc({lat:%.5f,lon:%.5f})",
                        l.getLatitude(), l.getLongitude());
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(js, null);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_LOCATION) return;
        boolean granted = false;
        for (int result : grantResults) {
            if (result == PackageManager.PERMISSION_GRANTED) {
                granted = true;
                break;
            }
        }
        if (locPending) {
            locPending = false;
            if (granted) fetchNativeLocation();
            else replyLocation(null);
        }
        if (geoCallback != null) {
            geoCallback.invoke(geoOrigin, granted, false);
            geoCallback = null;
            geoOrigin = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    /** 生成 JSON 字符串字面量（用于 POST body） */
    private static String jsonStr(String s) {
        if (s == null) return "\"\"";
        StringBuilder b = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            switch (ch) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                default:
                    if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch));
                    else b.append(ch);
            }
        }
        return b.append('"').toString();
    }

    /** 生成 JS 单引号字符串字面量（用于 evaluateJavascript） */
    private static String jsStr(String s) {
        if (s == null) return "''";
        StringBuilder b = new StringBuilder("'");
        for (char ch : s.toCharArray()) {
            switch (ch) {
                case '\\': b.append("\\\\"); break;
                case '\'': b.append("\\'"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\u2028': b.append("\\u2028"); break;
                case '\u2029': b.append("\\u2029"); break;
                default: b.append(ch);
            }
        }
        return b.append('\'').toString();
    }

    private void replyParse(final String cb, final String json) {
        final String js = "window.__paParse&&window.__paParse(" + jsStr(cb) + "," + jsStr(json) + ")";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void replyDl(final String cb, final String msg) {
        final String js = "window.__paDl&&window.__paDl(" + jsStr(cb) + "," + jsStr(msg) + ")";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void replyDlProgress(final String cb, final int pct, final long received, final long total) {
        final String js = "window.__paDlProg&&window.__paDlProg(" + jsStr(cb) + "," + pct + "," + received + "," + total + ")";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private static String friendlyNetErr(Exception e) {
        if (e instanceof java.net.SocketTimeoutException) return "网络超时，请重试";
        if (e instanceof java.net.UnknownHostException || e instanceof java.net.ConnectException) return "网络连接失败，请检查网络";
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    private class Bridge {
        @JavascriptInterface
        public void setAlarms(String json) {
            Alarms.scheduleAll(MainActivity.this, json);
        }

        @JavascriptInterface
        public void setPinnedStatus(String json) {
            Notifications.updatePinned(MainActivity.this, json);
        }

        @JavascriptInterface
        public boolean saveBackup(String json) {
            if (json == null) return false;
            try {
                String name = "个人助手备份-"
                        + new SimpleDateFormat("yyyy-MM-dd HH-mm", Locale.CHINA).format(new Date())
                        + ".json";
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                OutputStream out = getContentResolver().openOutputStream(uri);
                if (out == null) return false;
                out.write(json.getBytes(StandardCharsets.UTF_8));
                out.close();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void getLocation() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestNativeLocation();
                }
            });
        }

        /** 后台下载视频到 下载/个人助手/，进度通过 __paDlProg，结果通过 window.__paDl(cb, msg) 回报 */
        @JavascriptInterface
        public void saveVideo(final String url, final String fileName, final String referer, final String ua, final String cb) {
            if (url == null || url.isEmpty()) { replyDl(cb, "直链是空的"); return; }
            new Thread(new Runnable() {
                @Override
                public void run() {
                    String msg;
                    String name = (fileName == null || fileName.trim().isEmpty()) ? "video.mp4" : fileName.trim();
                    name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                    java.net.HttpURLConnection c = null;
                    InputStream in = null;
                    OutputStream out = null;
                    Uri uri = null;
                    boolean ok = false;
                    try {
                        c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                        c.setInstanceFollowRedirects(true);
                        c.setConnectTimeout(15000);
                        c.setReadTimeout(120000);
                        c.setRequestProperty("User-Agent", ua == null || ua.isEmpty()
                                ? "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36" : ua);
                        if (referer != null && !referer.isEmpty()) c.setRequestProperty("Referer", referer);
                        int code = c.getResponseCode();
                        if (code == 403) throw new Exception("直链已过期或被拦截（HTTP 403），请重新解析");
                        if (code >= 400) throw new Exception("服务器返回 HTTP " + code);
                        long contentLen = c.getContentLengthLong();
                        in = c.getInputStream();

                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                        values.put(MediaStore.Downloads.MIME_TYPE, "video/mp4");
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/个人助手");
                        uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) throw new Exception("创建文件失败");
                        out = getContentResolver().openOutputStream(uri);
                        if (out == null) throw new Exception("打开文件失败");
                        byte[] buf = new byte[8192];
                        long total = 0;
                        int lastPct = -1;
                        long lastPush = 0;
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            total += n;
                            long now = System.currentTimeMillis();
                            int pct = contentLen > 0 ? (int) Math.min(100, (total * 100L) / contentLen) : -1;
                            if ((pct >= 0 && pct >= lastPct + 2) || now - lastPush >= 250) {
                                lastPct = pct;
                                lastPush = now;
                                replyDlProgress(cb, pct, total, contentLen);
                            }
                        }
                        out.flush();
                        if (total == 0) throw new Exception("下载到的视频是空的");
                        ok = true;
                        msg = "下载完成";
                    } catch (Exception e) {
                        msg = "下载失败：" + friendlyNetErr(e);
                    } finally {
                        try { if (out != null) out.close(); } catch (Exception ignored) {}
                        try { if (in != null) in.close(); } catch (Exception ignored) {}
                        if (c != null) c.disconnect();
                        if (!ok && uri != null) {
                            try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) {}
                        }
                    }
                    Notifications.notifyDownload(MainActivity.this,
                            ok ? "下载完成" : "下载失败", ok ? name : msg);
                    replyDl(cb, msg);
                }
            }).start();
        }

        /** 下载图片直链写入 相册/Pictures/个人助手/，结果通过 window.__paDl(cb, msg) 回报 */
        @JavascriptInterface
        public void saveImageUrl(final String url, final String fileName, final String cb) {
            if (url == null || url.isEmpty()) { replyDl(cb, "图片地址是空的"); return; }
            new Thread(new Runnable() {
                @Override
                public void run() {
                    String msg;
                    java.net.HttpURLConnection c = null;
                    InputStream in = null;
                    OutputStream out = null;
                    Uri uri = null;
                    boolean ok = false;
                    try {
                        c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                        c.setInstanceFollowRedirects(true);
                        c.setConnectTimeout(15000);
                        c.setReadTimeout(60000);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
                        int code = c.getResponseCode();
                        if (code == 403) throw new Exception("图片链接已过期（HTTP 403），请重新解析");
                        if (code >= 400) throw new Exception("服务器返回 HTTP " + code);
                        String ct = c.getContentType();
                        String mime = (ct != null && ct.startsWith("image/")) ? ct.split(";")[0].trim() : "";
                        if (mime.isEmpty()) mime = url.contains(".png") ? "image/png" : url.contains(".webp") ? "image/webp" : "image/jpeg";
                        String ext = mime.contains("png") ? ".png" : mime.contains("webp") ? ".webp" : ".jpg";
                        String name = (fileName == null || fileName.trim().isEmpty()) ? "image" : fileName.trim();
                        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                        if (!name.toLowerCase().endsWith(ext)) name = name + ext;

                        in = c.getInputStream();
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/个人助手");
                        uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) throw new Exception("创建文件失败");
                        out = getContentResolver().openOutputStream(uri);
                        if (out == null) throw new Exception("打开文件失败");
                        byte[] buf = new byte[8192];
                        long total = 0;
                        int n;
                        while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; }
                        out.flush();
                        if (total == 0) throw new Exception("下载到的文件是空的");
                        ok = true;
                        msg = "保存成功";
                    } catch (Exception e) {
                        msg = "保存失败：" + friendlyNetErr(e);
                    } finally {
                        try { if (out != null) out.close(); } catch (Exception ignored) {}
                        try { if (in != null) in.close(); } catch (Exception ignored) {}
                        if (c != null) c.disconnect();
                        if (!ok && uri != null) {
                            try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) {}
                        }
                    }
                    replyDl(cb, msg);
                }
            }).start();
        }

        /** 把 dataURL 图片写入 相册/Pictures/个人助手/，结果通过 window.__paDl(cb, msg) 回报 */
        @JavascriptInterface
        public void saveImage(final String dataUrl, final String fileName, final String cb) {
            if (dataUrl == null || !dataUrl.startsWith("data:image/")) { replyDl(cb, "图片数据无效"); return; }
            new Thread(new Runnable() {
                @Override
                public void run() {
                    String msg;
                    try {
                        int comma = dataUrl.indexOf(',');
                        String mime = dataUrl.substring(5, comma).split(";")[0];
                        byte[] bytes = android.util.Base64.decode(dataUrl.substring(comma + 1), android.util.Base64.DEFAULT);
                        String ext = mime.contains("png") ? ".png" : ".jpg";
                        String name = (fileName == null || fileName.trim().isEmpty()) ? "image" : fileName.trim();
                        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                        if (!name.toLowerCase().endsWith(ext)) name = name + ext;

                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/个人助手");
                        Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) throw new Exception("创建文件失败");
                        OutputStream out = getContentResolver().openOutputStream(uri);
                        if (out == null) throw new Exception("打开文件失败");
                        out.write(bytes);
                        out.close();
                        msg = "已保存到 相册/个人助手/" + name;
                    } catch (Exception e) {
                        msg = "保存失败：" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                    }
                    replyDl(cb, msg);
                }
            }).start();
        }

        /** 本地解析抖音 / B 站无水印直链，结果通过 window.__paParse(cb, json) 回传 */
        @JavascriptInterface
        public void parse(final String shareUrl, final String cb) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    replyParse(cb, LinkParser.parse(shareUrl));
                }
            }).start();
        }

        /** 主动发一条系统通知，用于图片保存完成等提示 */
        @JavascriptInterface
        public void notifyDone(final String title, final String text) {
            Notifications.notifyDownload(MainActivity.this,
                    title == null || title.isEmpty() ? "已完成" : title,
                    text == null ? "" : text);
        }
    }
}
