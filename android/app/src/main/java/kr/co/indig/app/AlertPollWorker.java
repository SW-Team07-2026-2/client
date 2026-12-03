package kr.co.indig.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebSettings;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 주기적 백그라운드 알림 폴링 워커 (Android WorkManager)
 * - WebView와 동일한 CookieManager 세션을 사용하여 /api/members/notifications 를 조회합니다.
 * - 새 안 읽은 알림이 있으면 안드로이드 상단 알림 팝업(헤즈업)을 표시합니다.
 */
public class AlertPollWorker extends Worker {

    private static final String TAG = "IndigAlertPoll";
    private static final String API_BASE_URL = "https://api.indig.co.kr";
    private static final String WEB_BASE_URL = "https://indig.co.kr";
    private static final String NOTIFICATIONS_URL = API_BASE_URL + "/api/members/notifications?size=10";
    private static final String REFRESH_URL = API_BASE_URL + "/api/auth/refresh";
    private static final String FALLBACK_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    public static final String CHANNEL_ID = "indig_alerts";
    public static final String EXTRA_ALERT_URL = "indig_alert_url";

    private static final String PREFS_NAME = "indig_alert_prefs";
    private static final String KEY_LAST_SEEN_ID = "last_seen_alert_id";
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 10_000;

    public AlertPollWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /**
     * 앱이 백그라운드로 내려갈 때 최초 기준 ID가 아직 없으면 미리 기록하여,
     * 앱 종료 직후 도착한 첫 백그라운드 알림이 누락되지 않도록 합니다.
     */
    public static void seedBaselineInBackground(Context appContext) {
        SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getLong(KEY_LAST_SEEN_ID, -1L) >= 0L) {
            return;
        }
        new Thread(() -> {
            try {
                CookieManager cookieManager = CookieManager.getInstance();
                String cookieHeader = cookieManager.getCookie(NOTIFICATIONS_URL);
                if (cookieHeader == null || cookieHeader.trim().isEmpty()) {
                    return;
                }
                HttpResponse response = fetchNotificationsStatic(appContext, cookieHeader);
                if (response.statusCode < 200 || response.statusCode >= 300 || response.body == null) {
                    return;
                }
                JSONArray items = parseItems(response.body);
                if (items == null) return;
                long maxId = 0L;
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.optJSONObject(i);
                    if (item != null) {
                        long id = item.optLong("id", 0L);
                        if (id > maxId) maxId = id;
                    }
                }
                prefs.edit().putLong(KEY_LAST_SEEN_ID, maxId).apply();
                Log.i(TAG, "Seeded baseline alert id=" + maxId);
            } catch (Exception e) {
                Log.w(TAG, "Baseline seed skipped: " + e.getMessage());
            }
        }).start();
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            Context context = getApplicationContext();
            CookieManager cookieManager = CookieManager.getInstance();
            // Path=/api/... 쿠키까지 포함되도록 전체 엔드포인트 URL로 조회
            String cookieHeader = cookieManager.getCookie(NOTIFICATIONS_URL);
            if (cookieHeader == null || cookieHeader.trim().isEmpty()) {
                Log.i(TAG, "Skip poll: no session cookie");
                return Result.success();
            }

            HttpResponse response = fetchNotificationsStatic(context, cookieHeader);
            if (response.statusCode == 401) {
                String refreshCookie = cookieManager.getCookie(REFRESH_URL);
                if (refreshCookie == null || refreshCookie.trim().isEmpty()) {
                    refreshCookie = cookieHeader;
                }
                if (refreshSession(context, cookieManager, refreshCookie)) {
                    String refreshedCookie = cookieManager.getCookie(NOTIFICATIONS_URL);
                    if (refreshedCookie != null && !refreshedCookie.trim().isEmpty()) {
                        response = fetchNotificationsStatic(context, refreshedCookie);
                    }
                }
            }

            if (response.statusCode < 200 || response.statusCode >= 300 || response.body == null) {
                Log.w(TAG, "Poll HTTP status=" + response.statusCode);
                return Result.success();
            }

            JSONArray items = parseItems(response.body);
            if (items == null || items.length() == 0) {
                return Result.success();
            }

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            long lastSeenId = prefs.getLong(KEY_LAST_SEEN_ID, -1L);

            long maxId = lastSeenId;
            List<JSONObject> unreadNewItems = new ArrayList<>();

            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                long id = item.optLong("id", -1L);
                if (id <= 0L) continue;
                if (id > maxId) {
                    maxId = id;
                }
                boolean isRead = item.optBoolean("isRead", false);
                if (lastSeenId >= 0L && !isRead && id > lastSeenId) {
                    unreadNewItems.add(item);
                }
            }

            // 최초 1회 실행 시에는 기존 알림을 스팸 발송하지 않고 기준 ID만 저장
            if (lastSeenId < 0L) {
                prefs.edit().putLong(KEY_LAST_SEEN_ID, Math.max(0L, maxId)).apply();
                Log.i(TAG, "Initialized lastSeenId=" + maxId);
                return Result.success();
            }

            if (maxId > lastSeenId) {
                prefs.edit().putLong(KEY_LAST_SEEN_ID, maxId).apply();
            }

            if (!unreadNewItems.isEmpty()) {
                ensureNotificationChannel(context);
                int showCount = Math.min(unreadNewItems.size(), 3);
                for (int i = 0; i < showCount; i++) {
                    showAlertNotification(unreadNewItems.get(i));
                }
                Log.i(TAG, "Displayed " + showCount + " background alert(s)");
            }

            return Result.success();
        } catch (Exception e) {
            Log.w(TAG, "Background alert poll failed: " + e.getMessage());
            return Result.success();
        }
    }

    private static JSONArray parseItems(String body) throws Exception {
        JSONObject root = new JSONObject(body);
        if (root.has("isSuccess") && !root.optBoolean("isSuccess", false)) {
            return null;
        }
        JSONObject payload = root.has("result") && !root.isNull("result")
            ? root.optJSONObject("result")
            : root;
        if (payload == null) {
            return null;
        }
        return payload.optJSONArray("items");
    }

    private static String resolveUserAgent(Context context) {
        try {
            String ua = WebSettings.getDefaultUserAgent(context);
            if (ua != null && !ua.trim().isEmpty()) {
                return ua;
            }
        } catch (Throwable ignored) {
            // fallback
        }
        return FALLBACK_USER_AGENT;
    }

    private static HttpResponse fetchNotificationsStatic(Context context, String cookieHeader) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(NOTIFICATIONS_URL).openConnection();
        try {
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Origin", WEB_BASE_URL);
            conn.setRequestProperty("Referer", WEB_BASE_URL + "/");
            conn.setRequestProperty("User-Agent", resolveUserAgent(context));
            conn.setRequestProperty("Cookie", cookieHeader);

            int status = conn.getResponseCode();
            String body = readStreamStatic(status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResponse(status, body);
        } finally {
            conn.disconnect();
        }
    }

    private boolean refreshSession(Context context, CookieManager cookieManager, String cookieHeader) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(REFRESH_URL).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Origin", WEB_BASE_URL);
            conn.setRequestProperty("Referer", WEB_BASE_URL + "/");
            conn.setRequestProperty("User-Agent", resolveUserAgent(context));
            conn.setRequestProperty("Cookie", cookieHeader);

            String xsrf = extractCookieValue(cookieHeader, "XSRF-TOKEN");
            if (xsrf != null && !xsrf.isEmpty()) {
                conn.setRequestProperty("X-XSRF-TOKEN", xsrf);
            }

            int status = conn.getResponseCode();
            if (status >= 200 && status < 300) {
                Map<String, List<String>> headers = conn.getHeaderFields();
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    if (entry.getKey() != null && entry.getKey().equalsIgnoreCase("Set-Cookie") && entry.getValue() != null) {
                        for (String setCookie : entry.getValue()) {
                            cookieManager.setCookie(API_BASE_URL, setCookie);
                        }
                    }
                }
                cookieManager.flush();
                return true;
            }
            Log.w(TAG, "Refresh in worker failed with status=" + status);
        } catch (Exception e) {
            Log.w(TAG, "Session refresh in worker failed: " + e.getMessage());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return false;
    }

    private String extractCookieValue(String cookieHeader, String name) {
        if (cookieHeader == null) return null;
        String[] parts = cookieHeader.split(";");
        for (String part : parts) {
            String trimmed = part.trim();
            int eq = trimmed.indexOf('=');
            if (eq > 0 && trimmed.substring(0, eq).trim().equals(name)) {
                return trimmed.substring(eq + 1).trim();
            }
        }
        return null;
    }

    private void showAlertNotification(JSONObject item) {
        Context context = getApplicationContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        long id = item.optLong("id", System.currentTimeMillis());
        String message = item.optString("message", "새로운 알림이 도착했습니다.");
        String path = resolveAlertPath(item);
        String separator = path.contains("?") ? "&" : "?";
        String targetUrl = WEB_BASE_URL + path + (id > 0 ? (separator + "readAlertId=" + id) : "");

        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra(EXTRA_ALERT_URL, targetUrl);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pendingIntent = PendingIntent.getActivity(context, (int) (id % Integer.MAX_VALUE), intent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("INDIG 알림")
            .setContentText(message)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVibrate(new long[]{0L, 200L, 100L, 200L})
            .setAutoCancel(true)
            .setContentIntent(pendingIntent);

        NotificationManagerCompat.from(context).notify((int) (id % Integer.MAX_VALUE), builder.build());
    }

    private String resolveAlertPath(JSONObject item) {
        String target = item.isNull("target") ? "" : item.optString("target", "");
        long targetId = item.isNull("targetId") ? -1L : item.optLong("targetId", -1L);
        long artistId = item.isNull("artistId") ? -1L : item.optLong("artistId", -1L);

        switch (target) {
            case "CONCERT":
                return targetId > 0 ? "/concert/" + targetId : "/concert";
            case "ALBUM":
            case "PHYSICAL_ALBUM":
                return targetId > 0 ? "/album/" + targetId : "/album";
            case "GOODS":
                return targetId > 0 ? "/goods/" + targetId : "/goods";
            case "ORDER":
                return targetId > 0 ? "/mypage/order?orderId=" + targetId : "/mypage/order";
            case "BOOKING":
                return targetId > 0 ? "/mypage/ticket?bookingId=" + targetId : "/mypage/ticket";
            case "ARTIST": {
                long resolvedId = targetId > 0 ? targetId : artistId;
                return resolvedId > 0 ? "/artist/" + resolvedId : "/artist";
            }
            default:
                return artistId > 0 ? "/artist/" + artistId : "/alert";
        }
    }

    public static void ensureNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "INDIG 알림",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("공연, 앨범, 굿즈, 예매 및 주문 알림");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0L, 200L, 100L, 200L});
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private static String readStreamStatic(InputStream stream) throws Exception {
        if (stream == null) return null;
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private static final class HttpResponse {
        final int statusCode;
        final String body;

        HttpResponse(int statusCode, String body) {
            this.statusCode = statusCode;
            this.body = body;
        }
    }
}
