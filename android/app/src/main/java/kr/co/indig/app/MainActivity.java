package kr.co.indig.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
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
import com.getcapacitor.BridgeWebViewClient;

import java.net.URISyntaxException;
import java.util.concurrent.TimeUnit;

public class MainActivity extends BridgeActivity {

    private static final int REQUEST_POST_NOTIFICATIONS = 1001;
    private static final String ALERT_WORK_NAME = "indig_alert_periodic_poll";
    private static final String ALERT_ONETIME_WORK_NAME = "indig_alert_followup_poll";
    private static final String PREFS_NAME = "indig_alert_prefs";
    private static final String KEY_PERMISSION_REQUESTED = "notification_permission_requested";
    private String pendingAlertUrl = null;
    private boolean permissionPromptScheduled = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractAlertUrl(intent);
        openPendingAlertUrlIfReady();
    }

    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        AlertPollWorker.snapshotCookiesAndSeedBaseline(getApplicationContext());
    }

    @Override
    public void onStop() {
        super.onStop();
        scheduleFollowupBackgroundPoll();
    }

    private void configureWebView() {
        if (bridge == null || bridge.getWebView() == null) return;

        WebView webView = bridge.getWebView();
        webView.setBackgroundColor(Color.parseColor("#070709"));
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && handleExternalScheme(view, uri.toString())) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null && handleExternalScheme(view, url)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, url);
            }
        });
    }

    /**
     * 카카오톡 간편로그인, 토스페이먼츠 카드사/간편결제 앱(intent://, kakaotalk://, supertoss:// 등) 처리
     */
    private boolean handleExternalScheme(WebView view, String url) {
        if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("javascript:") || url.startsWith("about:")) {
            return false;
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
                    view.loadUrl(fallbackUrl);
                    return true;
                }

                String packageName = intent.getPackage();
                if (packageName != null && !packageName.isEmpty()) {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName)));
                    return true;
                }
            } catch (URISyntaxException | ActivityNotFoundException ignored) {
                return true;
            }
            return true;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException ignored) {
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
        if (url != null && url.startsWith("https://indig.co.kr")) {
            pendingAlertUrl = url;
            intent.removeExtra(AlertPollWorker.EXTRA_ALERT_URL);
        }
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
