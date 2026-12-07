package kr.co.indig.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

import java.net.URISyntaxException;
import java.util.concurrent.TimeUnit;

public class MainActivity extends BridgeActivity {

    private static final int REQUEST_POST_NOTIFICATIONS = 1001;
    private static final String ALERT_WORK_NAME = "indig_alert_periodic_poll";
    private static final String ALERT_ONETIME_WORK_NAME = "indig_alert_followup_poll";
    private static final String PREFS_NAME = "indig_alert_prefs";
    private static final String KEY_PERMISSION_REQUESTED = "notification_permission_requested";
    private static final String APP_BASE_URL = "https://indig.co.kr";
    private static final String APP_CUSTOM_SCHEME = "indig";
    private String pendingAlertUrl = null;
    private boolean permissionPromptScheduled = false;
    private boolean hasPausedOnce = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        AppFileLogger.installCrashHandler(this);
        AppFileLogger.i(
            this,
            "App",
            "onCreate | sdk=" + Build.VERSION.SDK_INT + " model=" + Build.MANUFACTURER + " " + Build.MODEL
        );
        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(Color.TRANSPARENT),
            SystemBarStyle.dark(Color.TRANSPARENT)
        );

        AlertPollWorker.ensureNotificationChannel(this);
        scheduleBackgroundAlertPolling();

        configureWebView();

        extractAlertUrl(getIntent());
    }

    @Override
    public void onStart() {
        super.onStart();
        openPendingAlertUrlIfReady();
    }

    @Override
    public void onResume() {
        super.onResume();
        requestNotificationPermissionOnFirstLaunch();
        if (hasPausedOnce) {
            recoverBlankWebViewIfNeeded();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        AppFileLogger.i(this, "App", "onNewIntent | data=" + AppFileLogger.sanitizeUrl(intent != null && intent.getData() != null ? intent.getData().toString() : "null"));
        extractAlertUrl(intent);
        openPendingAlertUrlIfReady();
    }

    @Override
    public void onPause() {
        super.onPause();
        hasPausedOnce = true;
        CookieManager.getInstance().flush();
        AlertPollWorker.snapshotCookiesAndSeedBaseline(getApplicationContext());
        AppFileLogger.i(this, "App", "onPause");
    }

    @Override
    public void onStop() {
        super.onStop();
        scheduleFollowupBackgroundPoll();
        AppFileLogger.i(this, "App", "onStop (scheduled 15m followup poll)");
    }

    private void configureWebView() {
        if (bridge == null || bridge.getWebView() == null) return;

        WebView webView = bridge.getWebView();
        webView.setBackgroundColor(Color.parseColor("#070709"));
        // Android 12+ 네이티브 WebView 스트래치 오버스크롤을 꺼서 웹 Pull-to-Refresh 제스처 충돌 차단
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        // 핀치 줌인/줌아웃으로 화면 자체가 확대되는 버그 차단
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        // 카드사/간편결제 팝업이 별도 빈 창으로 빠져 검은 화면이 되지 않도록 동일 WebView 내부에서 처리
        settings.setSupportMultipleWindows(false);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                return interceptNavigation(view, uri.toString());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url == null) return false;
                return interceptNavigation(view, url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && error != null) {
                    AppFileLogger.e(
                        MainActivity.this,
                        "WebViewError",
                        "main=" + request.isForMainFrame()
                            + " code=" + error.getErrorCode()
                            + " desc=" + error.getDescription()
                            + " url=" + AppFileLogger.sanitizeUrl(request.getUrl() != null ? request.getUrl().toString() : "")
                    );
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (request != null && errorResponse != null && errorResponse.getStatusCode() >= 400) {
                    AppFileLogger.w(
                        MainActivity.this,
                        "WebViewHTTP",
                        "status=" + errorResponse.getStatusCode()
                            + " main=" + request.isForMainFrame()
                            + " url=" + AppFileLogger.sanitizeUrl(request.getUrl() != null ? request.getUrl().toString() : "")
                    );
                }
            }
        });

        webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                if (consoleMessage != null && consoleMessage.message() != null) {
                    ConsoleMessage.MessageLevel level = consoleMessage.messageLevel();
                    if (level == ConsoleMessage.MessageLevel.ERROR) {
                        AppFileLogger.e(
                            MainActivity.this,
                            "JS",
                            consoleMessage.message() + " (" + AppFileLogger.sanitizeUrl(consoleMessage.sourceId()) + ":" + consoleMessage.lineNumber() + ")"
                        );
                    } else if (level == ConsoleMessage.MessageLevel.WARNING) {
                        AppFileLogger.w(
                            MainActivity.this,
                            "JS",
                            consoleMessage.message() + " (" + AppFileLogger.sanitizeUrl(consoleMessage.sourceId()) + ":" + consoleMessage.lineNumber() + ")"
                        );
                    }
                }
                return super.onConsoleMessage(consoleMessage);
            }
        });
    }

    /**
     * WebView 내비게이션 분기 처리:
     * - http/https/javascript/about: Capacitor Bridge.launchIntent의 외부 브라우저 강제 이탈을 막고
     *   토스페이먼츠/PG/카드사/간편결제 모든 웹 리다이렉트를 항상 인앱 WebView 안에서 완결
     * - indig://: 결제/외부 앱 복귀용 커스텀 스킴을 인앱으로 흡수
     * - intent:// 및 외부 앱 스킴(supertoss://, kakaopay://, kakaotalk://, 카드사 앱 등): 외부 앱 호출
     */
    private boolean interceptNavigation(WebView view, String url) {
        if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("javascript:") || url.startsWith("about:")) {
            return false;
        }
        return handleExternalScheme(view, url);
    }

    /**
     * 카카오톡 간편로그인, 토스페이먼츠 카드사/간편결제 앱(intent://, kakaotalk://, supertoss:// 등) 처리
     */
    private boolean handleExternalScheme(WebView view, String url) {
        AppFileLogger.i(this, "Scheme", "intercept=" + AppFileLogger.sanitizeUrl(url));
        if (url.startsWith(APP_CUSTOM_SCHEME + "://")) {
            String resolved = resolveCustomSchemeToWebUrl(Uri.parse(url));
            if (resolved != null) {
                view.loadUrl(resolved);
            }
            return true;
        }

        if (url.startsWith("intent://")) {
            try {
                Intent intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                if (intent.resolveActivity(getPackageManager()) != null) {
                    startActivity(intent);
                    return true;
                }

                String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                    AppFileLogger.i(this, "Scheme", "intent fallback=" + AppFileLogger.sanitizeUrl(fallbackUrl));
                    view.loadUrl(fallbackUrl);
                    return true;
                }

                String packageName = intent.getPackage();
                if (packageName != null && !packageName.isEmpty()) {
                    AppFileLogger.w(this, "Scheme", "app not installed, opening market pkg=" + packageName);
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName)));
                    return true;
                }
            } catch (URISyntaxException | ActivityNotFoundException e) {
                AppFileLogger.e(this, "Scheme", "intent launch failed: " + e.getMessage());
                return true;
            }
            return true;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            AppFileLogger.w(this, "Scheme", "no handler for scheme: " + e.getMessage());
            return true;
        }
    }

    private void requestNotificationPermissionOnFirstLaunch() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        if (permissionPromptScheduled) {
            return;
        }
        android.content.SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_PERMISSION_REQUESTED, false)) {
            return;
        }

        permissionPromptScheduled = true;
        getWindow().getDecorView().post(() -> {
            if (isFinishing() || isDestroyed()) return;
            prefs.edit().putBoolean(KEY_PERMISSION_REQUESTED, true).apply();
            ActivityCompat.requestPermissions(
                this,
                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                REQUEST_POST_NOTIFICATIONS
            );
        });
    }

    private void scheduleBackgroundAlertPolling() {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();

        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
            AlertPollWorker.class,
            15,
            TimeUnit.MINUTES
        )
            .setConstraints(constraints)
            .build();

        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            ALERT_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        );
    }

    /**
     * 앱이 백그라운드로 내려가거나 닫힐 때 15분 뒤 1회성 후속 폴링을 별도 예약하여
     * PeriodicWorkRequest의 flex 지연 없이 첫 백그라운드 알림이 제때 도달하도록 보강합니다.
     */
    private void scheduleFollowupBackgroundPoll() {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();

        OneTimeWorkRequest followup = new OneTimeWorkRequest.Builder(AlertPollWorker.class)
            .setInitialDelay(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build();

        WorkManager.getInstance(getApplicationContext()).enqueueUniqueWork(
            ALERT_ONETIME_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            followup
        );
    }

    private void extractAlertUrl(Intent intent) {
        if (intent == null) return;
        String url = intent.getStringExtra(AlertPollWorker.EXTRA_ALERT_URL);
        if (url != null && url.startsWith(APP_BASE_URL)) {
            pendingAlertUrl = url;
            intent.removeExtra(AlertPollWorker.EXTRA_ALERT_URL);
            return;
        }

        Uri data = intent.getData();
        if (data == null) return;

        // 1) Android App Links (https://indig.co.kr/... 또는 https://www.indig.co.kr/...)
        String scheme = data.getScheme();
        String host = data.getHost();
        if (("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
            && ("indig.co.kr".equalsIgnoreCase(host) || "www.indig.co.kr".equalsIgnoreCase(host))) {
            String resolved = normalizeAppLinkUri(data);
            if (resolved != null) {
                pendingAlertUrl = resolved;
            }
            intent.setData(null);
            return;
        }

        // 2) 결제 앱 복귀 또는 모바일 웹 "앱으로 열기" 배너의 indig:// 딥링크
        if (APP_CUSTOM_SCHEME.equalsIgnoreCase(scheme)) {
            String resolved = resolveCustomSchemeToWebUrl(data);
            if (resolved != null) {
                pendingAlertUrl = resolved;
            }
            intent.setData(null);
        }
    }

    private String normalizeAppLinkUri(Uri data) {
        String path = data.getEncodedPath();
        String query = data.getEncodedQuery();
        String fragment = data.getEncodedFragment();
        StringBuilder sb = new StringBuilder(APP_BASE_URL);
        if (path != null && !path.isEmpty()) {
            if (!path.startsWith("/")) sb.append('/');
            sb.append(path);
        }
        if (query != null && !query.isEmpty()) {
            sb.append('?').append(query);
        }
        if (fragment != null && !fragment.isEmpty()) {
            sb.append('#').append(fragment);
        }
        return sb.toString();
    }

    private String resolveCustomSchemeToWebUrl(Uri data) {
        if (data == null) return null;
        String host = data.getHost();
        String path = data.getEncodedPath();
        String query = data.getEncodedQuery();
        String fragment = data.getEncodedFragment();

        // bare indig:// 복귀는 기존 결제 WebView 세션을 그대로 유지하기 위해 재로딩하지 않음
        if ((host == null || host.isEmpty()) && (path == null || path.isEmpty() || "/".equals(path))) {
            return null;
        }

        // 모바일 웹 "앱으로 열기" 배너 포맷: indig://open?to=%2Fconcert%2F107%3F...
        if ("open".equalsIgnoreCase(host)) {
            String target = data.getQueryParameter("to");
            if (target == null || target.isEmpty() || !target.startsWith("/") || target.startsWith("//")) {
                return APP_BASE_URL;
            }
            return APP_BASE_URL + target;
        }

        StringBuilder sb = new StringBuilder(APP_BASE_URL);
        if (host != null && !host.isEmpty()) {
            sb.append('/').append(host);
        }
        if (path != null && !path.isEmpty()) {
            if (!path.startsWith("/")) sb.append('/');
            sb.append(path);
        }
        if (query != null && !query.isEmpty()) {
            sb.append('?').append(query);
        }
        if (fragment != null && !fragment.isEmpty()) {
            sb.append('#').append(fragment);
        }
        return sb.toString();
    }

    /** 외부 결제/인증 앱 이탈 후 앱 복귀 시 WebView가 about:blank 검은 화면에 머물러 있으면 자동 복구 */
    private void recoverBlankWebViewIfNeeded() {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) return;
        webView.post(() -> {
            String currentUrl = webView.getUrl();
            if ("about:blank".equals(currentUrl)) {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    webView.loadUrl(APP_BASE_URL);
                }
            }
        });
    }

    private void openPendingAlertUrlIfReady() {
        if (pendingAlertUrl == null) return;
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) return;

        String urlToLoad = pendingAlertUrl;
        pendingAlertUrl = null;
        webView.post(() -> webView.loadUrl(urlToLoad));
    }
}
