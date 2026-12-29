import JSZip from 'jszip';

export const ANDROID_SDK_VERSION = '1.0.0';
export const ANDROID_SDK_FILENAME = 'daily-assistant-android-sdk.zip';

function sanitizeBaseUrl(rawOrigin: string): string {
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-zA-Z0-9.:-]+$/.test(trimmed)) {
    return trimmed;
  }
  return 'http://10.0.2.2:3000';
}

export async function buildAndroidSdkZipBuffer(originUrl: string): Promise<Buffer> {
  const baseUrl = sanitizeBaseUrl(originUrl);
  const zip = new JSZip();

  // Root Gradle files
  zip.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "DailyAssistantAndroidSDK"
include(":sdk")
include(":app")
`,
  );

  zip.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("com.android.library") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`,
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
  );

  // README with honest build & integration instructions
  zip.file(
    'README.md',
    `# Daily Assistant Android SDK & App Wrapper (v${ANDROID_SDK_VERSION})

Pre-configured Kotlin Android Studio project containing:

- **\`:sdk\`** — Reusable Android library module (\`com.dailyassistant.sdk\`) producing \`dailyassistant-sdk.aar\`:
  - \`DailyAssistantClient\`: Kotlin HTTP client for \`/api/health\`, \`/api/assistant/insight\`, \`/api/assistant/parse-task\`, \`/api/assistant/tts\`, and \`/api/music/stream/:trackId\`.
  - \`DailyAssistantBridge\`: Native \`@JavascriptInterface\` bridge for Android notifications, TextToSpeech, haptics, toast alerts, and system sharing.
  - \`DailyAssistantWebView\`: Ready-to-use WebView wrapper with persistent \`localStorage\`, media playback, and offline fallback caching.
  - \`ProductivityCalculator\`: Kotlin port of the exact 0–100 Productivity Score formula for native widgets and dashboards.
- **\`:app\`** — Ready-to-compile Android app shell (\`com.dailyassistant.app\`) wired to your Daily Assistant instance:
  - Target URL: \`${baseUrl}\`
  - Includes Android 13+ notification permission flow, back-button handling, and offline retry screen.

## Requirements

- Android Studio Ladybug (2024.2+) or Gradle with JDK 17+
- Android SDK Platform 35 (\`minSdk 24\`)

## Build an APK or Reusable SDK AAR

Open this folder in **Android Studio**, let Gradle sync, and then run:

\`\`\`bash
# Build a debug APK you can install on any Android phone
gradle :app:assembleDebug
# Output: app/build/outputs/apk/debug/app-debug.apk

# Build the standalone reusable Android SDK (.aar)
gradle :sdk:assembleRelease
# Output: sdk/build/outputs/aar/sdk-release.aar
\`\`\`

## Quick Kotlin SDK Usage

\`\`\`kotlin
import com.dailyassistant.sdk.*

val client = DailyAssistantClient(
    DailyAssistantConfig(baseUrl = "${baseUrl}")
)

// Fetch Today's Brief on a background thread
val result = client.fetchInsight(
    mode = InsightMode.BRIEFING,
    currentTimeLabel = "09:30:00 AM",
    dateLabel = "Monday, December 21",
    shelves = listOf(TaskShelf("town", "Town Works", "11:00 AM - 3:00 PM")),
    tasks = listOf(TaskItem("1", "11:00", "Update documents", "town", completed = false))
)
result.onSuccess { println(it.text) }
\`\`\`

> **Note:** No API keys are bundled in this SDK. All AI voice and insight calls go securely through your hosted server (\`${baseUrl}/api/*\`). To point at a different server, edit \`DailyAssistantConfig.baseUrl\` or \`app/src/main/res/values/strings.xml\`.
`,
  );

  // :sdk Library Module
  zip.file(
    'sdk/build.gradle.kts',
    `plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.dailyassistant.sdk"
    compileSdk = 35

    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.annotation:annotation:1.9.1")
}
`,
  );

  zip.file('sdk/consumer-rules.pro', `-keepattributes JavascriptInterface
-keepclassmembers class com.dailyassistant.sdk.DailyAssistantBridge {
    @android.webkit.JavascriptInterface <methods>;
}
`);

  zip.file(
    'sdk/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.VIBRATE" />
</manifest>
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/DailyAssistantConfig.kt',
    `package com.dailyassistant.sdk

/**
 * Runtime configuration for the Daily Assistant Android SDK.
 * Connects to your hosted Daily Assistant server proxy without embedding API keys.
 */
data class DailyAssistantConfig(
    val baseUrl: String = "${baseUrl}",
    val connectTimeoutMs: Int = 15_000,
    val readTimeoutMs: Int = 30_000,
    val defaultVoice: VoicePreset = VoicePreset.KORE,
    val notificationChannelId: String = "daily_assistant_reminders"
) {
    val normalizedBaseUrl: String
        get() = baseUrl.trim().trimEnd('/')
}
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/Models.kt',
    `package com.dailyassistant.sdk

enum class VoicePreset(val apiValue: String, val displayName: String) {
    KORE("kore", "Kore"),
    ZEPHYR("zephyr", "Zephyr"),
    VELVET("velvet", "Velvet")
}

enum class InsightMode(val apiValue: String) {
    BRIEFING("briefing"),
    MOTIVATE("motivate")
}

data class TaskShelf(
    val id: String,
    val name: String,
    val timeWindow: String = ""
)

data class TaskItem(
    val id: String,
    val time: String,
    val title: String,
    val shelfId: String,
    val completed: Boolean = false
)

data class InsightResponse(
    val text: String
)

data class ParsedTask(
    val title: String,
    val time24: String,
    val shelfId: String
)

data class TtsAudioResponse(
    val audioDataUrl: String
)

data class ProductivityScoreResult(
    val score: Int,
    val label: String,
    val tone: String
)

object RoyaltyFreeTracks {
    const val GYMNOPEDIE_1 = "gymnopedie-1"
    const val AMBIMENT = "ambiment"
    const val RELAXING_PIANO = "relaxing-piano"
    const val DEEP_RELAXATION = "deep-relaxation"
    const val ETHEREAL_RELAXATION = "ethereal-relaxation"
    const val PORCH_SWING = "porch-swing"
    const val FLUIDSCAPE = "fluidscape"
    const val CLEAN_SOUL = "clean-soul"
}
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/ProductivityCalculator.kt',
    `package com.dailyassistant.sdk

import kotlin.math.floor
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Exact Kotlin port of the web app's daily Productivity Score calculation.
 */
object ProductivityCalculator {
    fun computeScore(
        completedTasks: Int,
        totalTasks: Int,
        focusMinutes: Int = 0
    ): ProductivityScoreResult {
        if (totalTasks <= 0) {
            if (focusMinutes > 0) {
                val focusOnly = min(100, ((focusMinutes / 25.0) * 20.0).roundToInt())
                return ProductivityScoreResult(focusOnly, "Focus Day", "indigo")
            }
            return ProductivityScoreResult(0, "No Tasks", "slate")
        }

        val ratio = (completedTasks.toDouble() / totalTasks.toDouble()).coerceIn(0.0, 1.0)
        val baseScore = ratio * 100.0
        val bonus = if (completedTasks > 0) {
            min(10, floor(focusMinutes.coerceAtLeast(0) / 25.0).toInt() * 5)
        } else {
            0
        }
        val score = min(100, (baseScore + bonus).roundToInt())

        return when {
            score >= 90 -> ProductivityScoreResult(score, "Peak Flow", "emerald")
            score >= 75 -> ProductivityScoreResult(score, "Strong Pace", "indigo")
            score >= 50 -> ProductivityScoreResult(score, "Steady Progress", "amber")
            score > 0 -> ProductivityScoreResult(score, "Warming Up", "amber")
            else -> ProductivityScoreResult(0, "Not Started", "slate")
        }
    }
}
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/DailyAssistantClient.kt',
    `package com.dailyassistant.sdk

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/**
 * Zero-dependency Kotlin REST client for the Daily Assistant backend API.
 * Call methods from a background thread (e.g. Coroutines Dispatchers.IO or Executor).
 */
class DailyAssistantClient(
    private val config: DailyAssistantConfig = DailyAssistantConfig()
) {
    fun checkHealth(): Result<Boolean> = runCatching {
        val conn = openConnection("/api/health", "GET")
        try {
            val code = conn.responseCode
            val body = readBody(conn, code)
            if (code !in 200..299) {
                throw IllegalStateException("Health check failed ($code): $body")
            }
            JSONObject(body).optBoolean("ok", false)
        } finally {
            conn.disconnect()
        }
    }

    fun fetchInsight(
        mode: InsightMode,
        currentTimeLabel: String,
        dateLabel: String,
        shelves: List<TaskShelf>,
        tasks: List<TaskItem>
    ): Result<InsightResponse> = runCatching {
        val payload = JSONObject().apply {
            put("mode", mode.apiValue)
            put("currentTimeLabel", currentTimeLabel)
            put("dateLabel", dateLabel)
            put("shelves", JSONArray().apply {
                shelves.forEach { shelf ->
                    put(JSONObject().apply {
                        put("id", shelf.id)
                        put("name", shelf.name)
                        put("timeWindow", shelf.timeWindow)
                    })
                }
            })
            put("tasks", JSONArray().apply {
                tasks.forEach { task ->
                    put(JSONObject().apply {
                        put("id", task.id)
                        put("time", task.time)
                        put("title", task.title)
                        put("shelfId", task.shelfId)
                        put("completed", task.completed)
                    })
                }
            })
        }
        val json = postJson("/api/assistant/insight", payload)
        InsightResponse(text = json.getString("text"))
    }

    fun parseSmartTask(
        inputText: String,
        shelves: List<TaskShelf>,
        currentTime24: String
    ): Result<ParsedTask> = runCatching {
        val payload = JSONObject().apply {
            put("inputText", inputText)
            put("currentTime24", currentTime24)
            put("shelves", JSONArray().apply {
                shelves.forEach { shelf ->
                    put(JSONObject().apply {
                        put("id", shelf.id)
                        put("name", shelf.name)
                        put("timeWindow", shelf.timeWindow)
                    })
                }
            })
        }
        val json = postJson("/api/assistant/parse-task", payload)
        ParsedTask(
            title = json.getString("title"),
            time24 = json.getString("time24"),
            shelfId = json.getString("shelfId")
        )
    }

    fun synthesizeVoice(
        text: String,
        voicePreset: VoicePreset = config.defaultVoice
    ): Result<TtsAudioResponse> = runCatching {
        val payload = JSONObject().apply {
            put("text", text)
            put("voicePreset", voicePreset.apiValue)
        }
        val json = postJson("/api/assistant/tts", payload)
        TtsAudioResponse(audioDataUrl = json.getString("audioDataUrl"))
    }

    /**
     * Returns the direct HTTP Range-compatible MP3 stream URL for ExoPlayer or MediaPlayer.
     */
    fun getMusicStreamUrl(trackId: String): String {
        return "\${config.normalizedBaseUrl}/api/music/stream/$trackId"
    }

    private fun postJson(path: String, payload: JSONObject): JSONObject {
        val conn = openConnection(path, "POST")
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }
            val code = conn.responseCode
            val body = readBody(conn, code)
            if (code !in 200..299) {
                val message = runCatching { JSONObject(body).optString("error") }.getOrNull()
                throw IllegalStateException(
                    if (!message.isNullOrBlank()) message else "Request failed ($code)"
                )
            }
            return JSONObject(body)
        } finally {
            conn.disconnect()
        }
    }

    private fun openConnection(path: String, method: String): HttpURLConnection {
        val url = URL("\${config.normalizedBaseUrl}$path")
        return (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = config.connectTimeoutMs
            readTimeout = config.readTimeoutMs
            setRequestProperty("Accept", "application/json")
        }
    }

    private fun readBody(conn: HttpURLConnection, code: Int): String {
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        if (stream == null) return ""
        return BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
    }
}
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/DailyAssistantBridge.kt',
    `package com.dailyassistant.sdk

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.Locale

/**
 * Native Android bridge exposed to the Daily Assistant web app as window.DailyAssistantAndroid.
 */
class DailyAssistantBridge(
    private val context: Context,
    private val channelId: String = "daily_assistant_reminders"
) : TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    init {
        ensureNotificationChannel()
        tts = TextToSpeech(context.applicationContext, this)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale.getDefault()
            ttsReady = true
        }
    }

    @JavascriptInterface
    fun showToast(message: String) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
    }

    @JavascriptInterface
    fun showNotification(title: String, message: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(message)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(context).notify(
            (System.currentTimeMillis() and 0x7fffffff).toInt(),
            notification
        )
    }

    @JavascriptInterface
    fun speak(text: String) {
        if (ttsReady) {
            tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "daily-assistant-utterance")
        }
    }

    @JavascriptInterface
    fun stopSpeaking() {
        tts?.stop()
    }

    @JavascriptInterface
    fun vibrate(durationMs: Long) {
        val safeDuration = durationMs.coerceIn(10L, 400L)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            manager?.defaultVibrator?.vibrate(
                VibrationEffect.createOneShot(safeDuration, VibrationEffect.DEFAULT_AMPLITUDE)
            )
        } else {
            @Suppress("DEPRECATION")
            val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            @Suppress("DEPRECATION")
            vibrator?.vibrate(safeDuration)
        }
    }

    @JavascriptInterface
    fun shareText(title: String, text: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, text)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(Intent.createChooser(intent, title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun release() {
        tts?.stop()
        tts?.shutdown()
        tts = null
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Daily Assistant Reminders",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Scheduled task alerts and focus timer reminders."
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            manager?.createNotificationChannel(channel)
        }
    }
}
`,
  );

  zip.file(
    'sdk/src/main/kotlin/com/dailyassistant/sdk/DailyAssistantWebView.kt',
    `package com.dailyassistant.sdk

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebSettings
import android.webkit.WebView

/**
 * Configures an Android WebView to host Daily Assistant with persistent localStorage,
 * audio playback, offline cache support, and the native Android JS bridge.
 */
object DailyAssistantWebView {
    @SuppressLint("SetJavaScriptEnabled")
    fun configure(
        webView: WebView,
        context: Context,
        config: DailyAssistantConfig = DailyAssistantConfig()
    ): DailyAssistantBridge {
        val bridge = DailyAssistantBridge(context, config.notificationChannelId)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = false
            allowContentAccess = false
        }
        webView.addJavascriptInterface(bridge, "DailyAssistantAndroid")
        return bridge
    }
}
`,
  );

  // :app Ready-to-Build Android APK Module
  zip.file(
    'app/build.gradle.kts',
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.dailyassistant.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.dailyassistant.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "${ANDROID_SDK_VERSION}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(project(":sdk"))
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
}
`,
  );

  zip.file(
    'app/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.VIBRATE" />

    <application
        android:allowBackup="true"
        android:icon="@drawable/ic_launcher_foreground"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.DailyAssistant"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
  );

  zip.file(
    'app/src/main/kotlin/com/dailyassistant/app/MainActivity.kt',
    `package com.dailyassistant.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.dailyassistant.sdk.DailyAssistantBridge
import com.dailyassistant.sdk.DailyAssistantConfig
import com.dailyassistant.sdk.DailyAssistantWebView

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var bridge: DailyAssistantBridge? = null

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* no-op */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val appUrl = getString(R.string.assistant_base_url)
        val config = DailyAssistantConfig(baseUrl = appUrl)

        webView = WebView(this)
        setContentView(webView)

        bridge = DailyAssistantWebView.configure(webView, this, config)
        webView.webViewClient = object : WebViewClient() {
            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    val html = """
                        <html><body style="font-family:Georgia,serif;background:#FAF6EF;color:#1F1610;padding:32px;text-align:center;">
                        <h2>Offline</h2>
                        <p style="color:#6B5744;">Could not reach Daily Assistant right now.</p>
                        <button onclick="location.reload()" style="background:#4F46E5;color:white;border:0;padding:12px 24px;border-radius:10px;font-size:15px;">Retry</button>
                        </body></html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(appUrl, html, "text/html", "UTF-8", null)
                }
            }
        }

        requestNotificationsIfNeeded()
        webView.loadUrl(appUrl)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    private fun requestNotificationsIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    override fun onDestroy() {
        bridge?.release()
        webView.destroy()
        super.onDestroy()
    }
}
`,
  );

  zip.file(
    'app/src/main/res/values/strings.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Daily Assistant</string>
    <string name="assistant_base_url">${baseUrl}</string>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/values/colors.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="cream_bg">#FAF6EF</color>
    <color name="oak_accent">#8C6239</color>
    <color name="indigo_primary">#4F46E5</color>
    <color name="ink_text">#1F1610</color>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/values/themes.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.DailyAssistant" parent="Theme.AppCompat.Light.NoActionBar">
        <item name="android:statusBarColor">@color/cream_bg</item>
        <item name="android:navigationBarColor">@color/cream_bg</item>
        <item name="android:windowLightStatusBar">true</item>
        <item name="android:windowBackground">@color/cream_bg</item>
    </style>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/drawable/ic_launcher_foreground.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FAF6EF"
        android:pathData="M0,0h108v108h-108z" />
    <path
        android:fillColor="#FFFFFF"
        android:strokeColor="#9A7246"
        android:strokeWidth="2"
        android:pathData="M24,22h60a8,8 0 0,1 8,8v48a8,8 0 0,1 -8,8h-60a8,8 0 0,1 -8,-8v-48a8,8 0 0,1 8,-8z" />
    <path
        android:fillColor="#8C6239"
        android:pathData="M26,34h56a2.5,2.5 0 0,1 0,5h-56a2.5,2.5 0 0,1 0,-5z" />
    <path
        android:fillColor="#D97706"
        android:pathData="M30,45a3,3 0 1,0 6,0a3,3 0 1,0 -6,0" />
    <path
        android:fillColor="#23170E"
        android:pathData="M40,43h32a2,2 0 0,1 0,4h-32a2,2 0 0,1 0,-4z" />
    <path
        android:fillColor="#8C6239"
        android:pathData="M26,56h56a2.5,2.5 0 0,1 0,5h-56a2.5,2.5 0 0,1 0,-5z" />
    <path
        android:fillColor="#059669"
        android:pathData="M30,67a3,3 0 1,0 6,0a3,3 0 1,0 -6,0" />
    <path
        android:fillColor="#23170E"
        android:pathData="M40,65h26a2,2 0 0,1 0,4h-26a2,2 0 0,1 0,-4z" />
    <path
        android:fillColor="#4F46E5"
        android:pathData="M79,23a6,6 0 1,0 0,12a6,6 0 1,0 0,-12z" />
</vector>
`,
  );

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
