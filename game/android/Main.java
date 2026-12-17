package cn.deidei.offline;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import java.io.IOException;

public final class Main extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @JavascriptInterface public void quit() {
        runOnUiThread(this::finish);
    }

    private static String mime(String path) {
        String ext = MimeTypeMap.getFileExtensionFromUrl(path);
        switch (ext) {
            case "js": return "application/javascript";
            case "wasm": return "application/wasm";
            case "webp": return "image/webp";
            default:
                String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return type == null ? "application/octet-stream" : type;
        }
    }

    private final class Assets extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri uri = req.getUrl();
            String path = uri.getPath();
            if ("GET".equals(req.getMethod()) && "https".equals(uri.getScheme())
                    && HOST.equals(uri.getAuthority()) && path != null && path.length() > 1
                    && !path.contains("..") && !path.contains("\\")) {
                try {
                    return new WebResourceResponse(mime(path), null, getAssets().open(path.substring(1)));
                } catch (IOException missing) {
                    // Never fall through to an external network request.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, null);
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            releaseWebView();
            if (!isFinishing()) {
                new AlertDialog.Builder(Main.this)
                    .setTitle("游戏画面已关闭")
                    .setMessage("可以重新打开游戏。本局进度无法恢复。")
                    .setCancelable(false)
                    .setPositiveButton("重新打开", (d, i) -> recreate())
                    .setNegativeButton("退出", (d, i) -> finish()).show();
            }
            return true;
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b1319);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        web.addJavascriptInterface(this, "Android");
        web.setWebViewClient(new Assets());
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && web != null) {
            web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
        }
    }

    @Override public void onBackPressed() {
        if (web == null) return;
        // Let the game close its current overlay, handle unsaved changes or pause play.
        web.evaluateJavascript("!!(window.mobileBack && window.mobileBack())", handled -> {
            if ("true".equals(handled) || isFinishing() || isDestroyed() || web == null) return;
            new AlertDialog.Builder(this).setMessage("退出叠叠？")
                .setNegativeButton("继续", null)
                .setPositiveButton("退出", (d, i) -> finish()).show();
        });
    }

    @Override protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    private void releaseWebView() {
        if (web == null) return;
        if (web.getParent() instanceof ViewGroup) ((ViewGroup)web.getParent()).removeView(web);
        web.destroy();
        web = null;
    }

    @Override protected void onDestroy() {
        releaseWebView();
        super.onDestroy();
    }
}
