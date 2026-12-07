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
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 주기적 백그라운드 알림 폴링 워커 (Android WorkManager)
 * - 앱이 최근 앱 목록에서 완전히 닫힌 상태에서도 동작하도록 CookieManager 쿠키를 SharedPreferences에 백업해 사용합니다.
 * - 401 만료 시 /api/auth/me에서 XSRF 토큰을 확보해 /api/auth/refresh를 재시도합니다.
 * - 새 안 읽은 알림이 있으면 안드로이드 상단 알림 팝업(헤즈업)과 진동을 표시합니다.
 */
public class AlertPollWorker extends Worker {

    private static final String TAG = "IndigAlertPoll";
    private static final String API_BASE_URL = "https://api.indig.co.kr";
    private static final String WEB_BASE_URL = "https://indig.co.kr";
    private static final String NOTIFICATIONS_URL = API_BASE_URL + "/api/members/notifications?size=10";
    private static final String REFRESH_URL = API_BASE_URL + "/api/auth/refresh";
    private static final String AUTH_ME_URL = API_BASE_URL + "/api/auth/me";
    private static final String FALLBACK_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    public static final String CHANNEL_ID = "indig_alerts";
    public static final String EXTRA_ALERT_URL = "indig_alert_url";

    private static final String PREFS_NAME = "indig_alert_prefs";
    private static final String KEY_LAST_SEEN_ID = "last_seen_alert_id";
    private static final String KEY_NOTIF_COOKIE = "saved_notifications_cookie";
    private static final String KEY_REFRESH_COOKIE = "saved_refresh_cookie";
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 10_000;
    private static final long FIRST_RUN_RECENT_WINDOW_MS = 30L * 60L * 1000L; // 30분

    public AlertPollWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /**
     * 앱이 백그라운드로 내려갈 때(메인 스레드) WebView 세션 쿠키를 SharedPreferences에 백업하고
     * 최초 기준 ID가 아직 없으면 미리 기록합니다.
     */
    public static void snapshotCookiesAndSeedBaseline(Context appContext) {
        SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String notifCookie = safeGetWebViewCookie(NOTIFICATIONS_URL);
        String refreshCookie = safeGetWebViewCookie(REFRESH_URL);

        SharedPreferences.Editor editor = prefs.edit();
        if (notifCookie != null && !notifCookie.trim().isEmpty()) {
            editor.putString(KEY_NOTIF_COOKIE, notifCookie);
        }
        if (refreshCookie != null && !refreshCookie.trim().isEmpty()) {
            editor.putString(KEY_REFRESH_COOKIE, refreshCookie);
        }
        editor.apply();

        final String effectiveCookie = (notifCookie != null && !notifCookie.trim().isEmpty())
            ? notifCookie
            : prefs.getString(KEY_NOTIF_COOKIE, null);
        if (effectiveCookie == null || effectiveCookie.trim().isEmpty()) {
            return;
        }
        if (prefs.getLong(KEY_LAST_SEEN_ID, -1L) >= 0L) {
            return;
        }

        new Thread(() -> {
            try {
                HttpResponse response = fetchNotificationsStatic(appContext, effectiveCookie);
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
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

            // 콜드 스타트 백그라운드에서 CookieManager가 null/세션쿠키 유실인 경우 백업 쿠키 사용
            String cookieHeader = resolveCookie(prefs, NOTIFICATIONS_URL, KEY_NOTIF_COOKIE);
            if (cookieHeader == null || cookieHeader.trim().isEmpty()) {
                Log.i(TAG, "Skip poll: no session cookie");
                AppFileLogger.i(context, TAG, "Skip poll: no session cookie");
                return Result.success();
            }

            HttpResponse response = fetchNotificationsStatic(context, cookieHeader);
            if (response.statusCode == 401) {
                AppFileLogger.i(context, TAG, "Poll got 401, attempting refresh");
                String refreshCookie = resolveCookie(prefs, REFRESH_URL, KEY_REFRESH_COOKIE);
                if (refreshCookie == null || refreshCookie.trim().isEmpty()) {
                    refreshCookie = cookieHeader;
                }
                String updatedCookie = refreshSession(context, prefs, refreshCookie);
                if (updatedCookie != null && !updatedCookie.trim().isEmpty()) {
                    AppFileLogger.i(context, TAG, "Refresh succeeded, retrying notifications");
                    response = fetchNotificationsStatic(context, updatedCookie);
                } else {
                    AppFileLogger.w(context, TAG, "Refresh failed");
                }
            }

            if (response.statusCode < 200 || response.statusCode >= 300 || response.body == null) {
                Log.w(TAG, "Poll HTTP status=" + response.statusCode);
                AppFileLogger.w(context, TAG, "Poll HTTP status=" + response.statusCode);
                return Result.success();
            }

            JSONArray items = parseItems(response.body);
            if (items == null || items.length() == 0) {
                return Result.success();
            }

            long lastSeenId = prefs.getLong(KEY_LAST_SEEN_ID, -1L);
            long maxId = lastSeenId;
            long nowMs = System.currentTimeMillis();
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
                if (isRead) continue;

                if (lastSeenId >= 0L) {
                    if (id > lastSeenId) {
                        unreadNewItems.add(item);
                    }
                } else {
                    // 최초 실행인데 기준 ID가 아직 없었던 경우에도 최근 30분 내 도착한 새 알림은 표시
                    if (isRecentAlert(item.optString("createdAt", ""), nowMs)) {
                        unreadNewItems.add(item);
                    }
                }
            }

            if (maxId > lastSeenId || lastSeenId < 0L) {
                prefs.edit().putLong(KEY_LAST_SEEN_ID, Math.max(0L, maxId)).apply();
            }

            if (!unreadNewItems.isEmpty()) {
                ensureNotificationChannel(context);
                int showCount = Math.min(unreadNewItems.size(), 3);
                for (int i = 0; i < showCount; i++) {
                    showAlertNotification(unreadNewItems.get(i));
                }
                Log.i(TAG, "Displayed " + showCount + " background alert(s)");
                AppFileLogger.i(context, TAG, "Displayed " + showCount + " background alert(s) (lastSeenId=" + maxId + ")");
            } else {
                Log.i(TAG, "Poll OK: no new unread alerts (lastSeenId=" + maxId + ")");
                AppFileLogger.i(context, TAG, "Poll OK: no new unread alerts (lastSeenId=" + maxId + ")");
            }

            return Result.success();
        } catch (Exception e) {
            Log.w(TAG, "Background alert poll failed: " + e.getMessage());
            AppFileLogger.e(getApplicationContext(), TAG, "Background alert poll failed", e);
            return Result.success();
        }
    }

    private static boolean isRecentAlert(String isoTime, long nowMs) {
        if (isoTime == null || isoTime.trim().isEmpty()) return false;
        try {
            long createdMs = Instant.parse(isoTime.trim()).toEpochMilli();
            return createdMs <= nowMs + 60_000L && (nowMs - createdMs) <= FIRST_RUN_RECENT_WINDOW_MS;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String safeGetWebViewCookie(String url) {
        try {
            CookieManager cm = CookieManager.getInstance();
            return cm != null ? cm.getCookie(url) : null;
        } catch (Throwable t) {
            Log.w(TAG, "CookieManager.getCookie failed: " + t.getMessage());
            return null;
        }
    }

    private static String resolveCookie(SharedPreferences prefs, String url, String prefKey) {
        String live = safeGetWebViewCookie(url);
        if (live != null && !live.trim().isEmpty()) {
            prefs.edit().putString(prefKey, live).apply();
            return live;
        }
        return prefs.getString(prefKey, null);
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

    private String fetchXsrfTokenFromAuthMe(Context context, String cookieHeader) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(AUTH_ME_URL).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Origin", WEB_BASE_URL);
            conn.setRequestProperty("Referer", WEB_BASE_URL + "/");
            conn.setRequestProperty("User-Agent", resolveUserAgent(context));
            conn.setRequestProperty("Cookie", cookieHeader);

            int status = conn.getResponseCode();
            String headerXsrf = conn.getHeaderField("X-XSRF-TOKEN");
            if (headerXsrf != null && !headerXsrf.trim().isEmpty()) {
                return headerXsrf.trim();
            }
            if (status >= 200 && status < 300) {
                String body = readStreamStatic(conn.getInputStream());
                if (body != null) {
                    JSONObject root = new JSONObject(body);
                    JSONObject result = root.optJSONObject("result");
                    if (result != null && result.has("xsrfToken")) {
                        String token = result.optString("xsrfToken", "");
                        if (!token.isEmpty()) return token;
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "fetchXsrfTokenFromAuthMe failed: " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private String refreshSession(Context context, SharedPreferences prefs, String cookieHeader) {
        String xsrf = extractCookieValue(cookieHeader, "XSRF-TOKEN");
        if (xsrf == null || xsrf.isEmpty()) {
            xsrf = fetchXsrfTokenFromAuthMe(context, cookieHeader);
        }

        String updated = executeRefreshPost(context, prefs, cookieHeader, xsrf);
        if (updated != null) {
            return updated;
        }

        // 403 CSRF 등으로 실패했을 수 있으므로 /api/auth/me에서 XSRF 재확보 후 1회 재시도
        String freshXsrf = fetchXsrfTokenFromAuthMe(context, cookieHeader);
        if (freshXsrf != null && !freshXsrf.equals(xsrf)) {
            return executeRefreshPost(context, prefs, cookieHeader, freshXsrf);
        }
        return null;
    }

    private String executeRefreshPost(Context context, SharedPreferences prefs, String cookieHeader, String xsrf) {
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
            if (xsrf != null && !xsrf.isEmpty()) {
                conn.setRequestProperty("X-XSRF-TOKEN", xsrf);
            }

            int status = conn.getResponseCode();
            if (status >= 200 && status < 300) {
                List<String> setCookies = new ArrayList<>();
                Map<String, List<String>> headers = conn.getHeaderFields();
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    if (entry.getKey() != null && entry.getKey().equalsIgnoreCase("Set-Cookie") && entry.getValue() != null) {
                        setCookies.addAll(entry.getValue());
                    }
                }

                try {
                    CookieManager cm = CookieManager.getInstance();
                    if (cm != null) {
                        for (String sc : setCookies) {
                            cm.setCookie(API_BASE_URL, sc);
                        }
                        cm.flush();
                    }
                } catch (Throwable ignored) {
                    // 백그라운드 CookieManager 실패 시 SharedPreferences 병합 쿠키만 사용
                }

                String merged = mergeCookies(cookieHeader, setCookies);
                prefs.edit()
                    .putString(KEY_NOTIF_COOKIE, merged)
                    .putString(KEY_REFRESH_COOKIE, merged)
                    .apply();
                return merged;
            }
            Log.w(TAG, "Refresh in worker failed with status=" + status);
        } catch (Exception e) {
            Log.w(TAG, "Session refresh in worker failed: " + e.getMessage());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return null;
    }

    private static String mergeCookies(String baseCookieHeader, List<String> setCookies) {
        Map<String, String> map = new LinkedHashMap<>();
        if (baseCookieHeader != null) {
            for (String part : baseCookieHeader.split(";")) {
                String trimmed = part.trim();
                int eq = trimmed.indexOf('=');
                if (eq > 0) {
                    map.put(trimmed.substring(0, eq).trim(), trimmed.substring(eq + 1).trim());
                }
            }
        }
        if (setCookies != null) {
            for (String sc : setCookies) {
                if (sc == null) continue;
                String firstPair = sc.split(";", 2)[0].trim();
                int eq = firstPair.indexOf('=');
                if (eq > 0) {
                    map.put(firstPair.substring(0, eq).trim(), firstPair.substring(eq + 1).trim());
                }
            }
        }
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> entry : map.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(entry.getKey()).append('=').append(entry.getValue());
        }
        return sb.toString();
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
