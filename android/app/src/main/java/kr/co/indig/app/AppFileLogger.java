package kr.co.indig.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * 안드로이드 다운로드 폴더(Download/indig_log.txt)에 앱 진단 로그를 기록하는 파일 로거
 * - Android 10+(API 29+)에서는 MediaStore.Downloads를 사용해 별도 저장소 권한 팝업 없이 기록합니다.
 * - 단일 백그라운드 스레드에서 순차 기록하여 UI/WebView 프레임을 절대 막지 않습니다.
 * - 2MB 초과 시 자동 로테이션하여 저장 공간 낭비를 방지합니다.
 */
public final class AppFileLogger {

    private static final String LOG_TAG = "IndigFileLogger";
    private static final String FILE_NAME = "indig_log.txt";
    private static final String PREFS_NAME = "indig_log_prefs";
    private static final String KEY_LOG_URI = "download_log_uri";
    private static final long MAX_FILE_BYTES = 2L * 1024L * 1024L; // 2 MB

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Object WRITE_LOCK = new Object();
    private static final Pattern SENSITIVE_QUERY_RE = Pattern.compile(
        "([?&](?:token|xsrf|xsrfToken|code|paymentKey|access_token|refresh_token)=)[^&#]*",
        Pattern.CASE_INSENSITIVE
    );

    private static volatile boolean crashHandlerInstalled = false;

    private AppFileLogger() {}

    public static void i(Context context, String tag, String message) {
        log(context, "INFO", tag, message);
    }

    public static void w(Context context, String tag, String message) {
        log(context, "WARN", tag, message);
    }

    public static void e(Context context, String tag, String message) {
        log(context, "ERROR", tag, message);
    }

    public static void e(Context context, String tag, String message, Throwable t) {
        String detail = t != null ? (message + " | " + Log.getStackTraceString(t)) : message;
        log(context, "ERROR", tag, detail);
    }

    public static String sanitizeUrl(String url) {
        if (url == null) return "";
        return SENSITIVE_QUERY_RE.matcher(url).replaceAll("$1***");
    }

    public static void installCrashHandler(Context context) {
        if (crashHandlerInstalled || context == null) return;
        crashHandlerInstalled = true;
        final Context appCtx = context.getApplicationContext();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            try {
                String line = formatLine(
                    "FATAL",
                    "UncaughtException",
                    "thread=" + thread.getName() + " | " + Log.getStackTraceString(throwable)
                );
                writeLineSync(appCtx, line);
            } catch (Throwable ignored) {
                // 크래시 핸들러 내부 예외 무시
            }
            if (previous != null) {
                previous.uncaughtException(thread, throwable);
            }
        });
    }

    private static void log(Context context, String level, String tag, String message) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        final String line = formatLine(level, tag, message);
        EXECUTOR.execute(() -> writeLineSync(appCtx, line));
    }

    private static String formatLine(String level, String tag, String message) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US);
        String ts = sdf.format(new Date());
        String cleanMsg = message == null ? "" : message.replace("\r", "");
        return "[" + ts + "] [" + level + "] [" + tag + "] " + cleanMsg + "\n";
    }

    private static void writeLineSync(Context context, String line) {
        synchronized (WRITE_LOCK) {
            byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                if (writeViaMediaStore(context, bytes)) {
                    return;
                }
            }
            writeViaLegacyFile(context, bytes);
        }
    }

    private static boolean writeViaMediaStore(Context context, byte[] bytes) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;

        ContentResolver resolver = context.getContentResolver();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Uri uri = resolveDownloadUri(resolver, prefs);
        if (uri == null) return false;

        if (appendToUri(resolver, uri, bytes)) {
            return true;
        }

        // 사용자가 Download/indig_log.txt를 삭제했거나 재설치로 접근 권한이 바뀐 경우 새로 생성
        prefs.edit().remove(KEY_LOG_URI).apply();
        Uri recreated = createDownloadLogEntry(resolver, prefs);
        if (recreated == null) return false;
        return appendToUri(resolver, recreated, bytes);
    }

    private static Uri resolveDownloadUri(ContentResolver resolver, SharedPreferences prefs) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;

        String cached = prefs.getString(KEY_LOG_URI, null);
        if (cached != null && !cached.isEmpty()) {
            return Uri.parse(cached);
        }

        Uri existing = findExistingDownloadUri(resolver);
        if (existing != null) {
            prefs.edit().putString(KEY_LOG_URI, existing.toString()).apply();
            return existing;
        }

        return createDownloadLogEntry(resolver, prefs);
    }

    private static Uri findExistingDownloadUri(ContentResolver resolver) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        String[] projection = new String[]{MediaStore.Downloads._ID};
        String selection = MediaStore.Downloads.DISPLAY_NAME + " = ?";
        String[] args = new String[]{FILE_NAME};

        try (Cursor cursor = resolver.query(
            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            args,
            MediaStore.Downloads.DATE_MODIFIED + " DESC"
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                long id = cursor.getLong(0);
                return Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id));
            }
        } catch (Throwable t) {
            Log.w(LOG_TAG, "Query Download URI failed: " + t.getMessage());
        }
        return null;
    }

    private static Uri createDownloadLogEntry(ContentResolver resolver, SharedPreferences prefs) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, FILE_NAME);
            values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

            Uri created = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (created != null) {
                prefs.edit().putString(KEY_LOG_URI, created.toString()).apply();
            }
            return created;
        } catch (Throwable t) {
            Log.w(LOG_TAG, "Create Download log entry failed: " + t.getMessage());
            return null;
        }
    }

    private static boolean appendToUri(ContentResolver resolver, Uri uri, byte[] bytes) {
        try {
            boolean shouldTruncate = false;
            try (ParcelFileDescriptor pfd = resolver.openFileDescriptor(uri, "r")) {
                if (pfd != null && pfd.getStatSize() > MAX_FILE_BYTES) {
                    shouldTruncate = true;
                }
            } catch (Throwable ignored) {
                // 크기 확인 실패 시 그냥 append 시도
            }

            String mode = shouldTruncate ? "wt" : "wa";
            try (OutputStream os = resolver.openOutputStream(uri, mode)) {
                if (os == null) return false;
                if (shouldTruncate) {
                    os.write("--- INDIG log rotated (exceeded 2MB) ---\n".getBytes(StandardCharsets.UTF_8));
                }
                os.write(bytes);
                os.flush();
                return true;
            }
        } catch (Throwable t) {
            Log.w(LOG_TAG, "Append to MediaStore URI failed: " + t.getMessage());
            return false;
        }
    }

    private static void writeViaLegacyFile(Context context, byte[] bytes) {
        try {
            File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) {
                dir = context.getFilesDir();
            }
            if (!dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
            File file = new File(dir, FILE_NAME);
            boolean truncate = file.exists() && file.length() > MAX_FILE_BYTES;
            try (FileOutputStream fos = new FileOutputStream(file, !truncate)) {
                if (truncate) {
                    fos.write("--- INDIG log rotated (exceeded 2MB) ---\n".getBytes(StandardCharsets.UTF_8));
                }
                fos.write(bytes);
                fos.flush();
            }
        } catch (Throwable t) {
            Log.w(LOG_TAG, "Legacy log write failed: " + t.getMessage());
        }
    }
}
