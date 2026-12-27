package com.teamprice.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.CalendarContract
import android.speech.RecognizerIntent
import android.util.Base64
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.GeolocationPermissions
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject
import java.io.File

/**
 * Shows the app's screens, which are the same files as the website (web/, copied into the APK when it is built),
 * and does what a web page cannot do as well: listening, sharing a picture, the calendar, messages while it is closed.
 *
 * The page and this class talk through one channel, open only to the app's own page (web/js/speech.js, "TeamPriceNative"):
 *   page -> phone  {do: "listen", lang} | {do: "share", text} | {do: "picture", data, name, text}
 *                  {do: "calendar", title, note, from, to, place} | {do: "notify", on, token, api, lang} | {do: "bars", light}
 *   phone -> page  {type: "heard", text | problem} | {type: "notes", on}
 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var page: JavaScriptReplyProxy? = null
    private var askedForPlace: Pair<String, GeolocationPermissions.Callback>? = null
    private var bars = androidx.core.graphics.Insets.NONE

    private val listening = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val words = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        tell(JSONObject().put("type", "heard").apply { if (words.isNullOrBlank()) put("problem", "nothing") else put("text", words) })
    }
    private val placePermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        askedForPlace?.let { (origin, answer) -> answer.invoke(origin, granted, false) }
        askedForPlace = null
    }
    private val notePermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { notesAnswered() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT), SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT))
        web = WebView(this).apply { setBackgroundColor(getColor(R.color.green)) }
        val frame = FrameLayout(this).apply { addView(web, MATCH_PARENT, MATCH_PARENT) }
        setContentView(frame)
        setUpPage()
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, 0, bars.right, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
            tellBars()
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("!!(window.tpBack && window.tpBack())") { used -> if (used != "true") finish() }
        }
        web.loadUrl(HOME + (if (savedInstanceState == null) wanted(intent) else null).orEmpty())
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        wanted(intent)?.let { web.loadUrl(HOME + it) }
    }

    /** What the person came for: a message they tapped, or text shared from another app. */
    private fun wanted(intent: Intent?): String? {
        intent?.getStringExtra(OPEN)?.let { if (SCREEN.matches(it)) return "#$it" }
        if (intent?.action != Intent.ACTION_SEND) return null
        val said = listOfNotNull(intent.getStringExtra(Intent.EXTRA_SUBJECT), intent.getStringExtra(Intent.EXTRA_TEXT)).joinToString(" ").take(600)
        return if (said.isBlank()) null else "?say=" + Uri.encode(said)
    }

    /** Tells the page how much room the status bar and the navigation bar need. */
    private fun tellBars() {
        val d = resources.displayMetrics.density
        web.evaluateJavascript(
            "document.documentElement?.style.setProperty('--safe-t','${bars.top / d}px');" +
                "document.documentElement?.style.setProperty('--safe-b','${bars.bottom / d}px')", null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpPage() {
        val files = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false  // the silent films
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                files.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == ORIGIN_HOST) return false
                open(request.url)  // every other link opens outside, never in here
                return true
            }

            override fun onPageFinished(view: WebView, url: String) = tellBars()

            // Phones with little memory may end the page's process: start again instead of closing the app.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                recreate()
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false)
                } else {
                    askedForPlace = origin to callback
                    placePermission.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                }
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "TeamPriceNative", setOf("https://$ORIGIN_HOST")) { _, message, _, fromPage, reply ->
                if (fromPage) message.data?.let { onPageMessage(it, reply) }
            }
        }
    }

    private fun onPageMessage(text: String, reply: JavaScriptReplyProxy) {
        val m = try { JSONObject(text) } catch (e: JSONException) { return }
        page = reply
        when (m.optString("do")) {
            "listen" -> listen(m.optString("lang", "en-IN"))
            "share" -> start(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, m.optString("text")), null))
            "picture" -> sharePicture(m)
            "calendar" -> start(Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE, m.optString("title")).putExtra(CalendarContract.Events.DESCRIPTION, m.optString("note"))
                .putExtra(CalendarContract.Events.EVENT_LOCATION, m.optString("place"))
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, m.optLong("from")).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, m.optLong("to")))
            "notify" -> notes(m)
            "bars" -> WindowCompat.getInsetsController(window, web).isAppearanceLightStatusBars = m.optBoolean("light")
        }
    }

    private fun listen(lang: String) {
        val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PROMPT, getString(R.string.say))
        try {
            listening.launch(ask)
        } catch (e: ActivityNotFoundException) {
            tell(JSONObject().put("type", "heard").put("problem", "nothing"))  // no speech window on this phone
        }
    }

    private fun sharePicture(m: JSONObject) {
        val folder = File(cacheDir, "share").apply { mkdirs() }
        folder.listFiles()?.forEach { it.delete() }  // the picture before is not needed any more
        val name = m.optString("name").replace(Regex("[^A-Za-z0-9-]"), "").take(40).ifEmpty { "team-price" }
        val file = File(folder, "$name.jpg")
        try {
            file.writeBytes(Base64.decode(m.optString("data"), Base64.DEFAULT))
        } catch (e: IllegalArgumentException) {
            return
        }
        val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val send = Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, m.optString("text"))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(null, uri)  // shows the picture in Android's share window
        start(Intent.createChooser(send, null))
    }

    /** Switches the messages on or off. The page hears back whether the phone allows them. */
    private fun notes(m: JSONObject) {
        if (!m.optBoolean("on")) return News.off(this)
        News.on(this, m.optString("token"), m.optString("api"), m.optString("lang", "en"))
        if (News.allowed(this) || Build.VERSION.SDK_INT < 33) notesAnswered() else notePermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun notesAnswered() {
        val on = News.allowed(this)
        if (!on) News.off(this)
        tell(JSONObject().put("type", "notes").put("on", on))
    }

    private fun tell(message: JSONObject) { page?.postMessage(message.toString()) }

    private fun open(uri: Uri) {
        when (uri.scheme) {
            "https", "http" -> start(Intent(Intent.ACTION_VIEW, uri))  // many small shops still have an http address
            "tel" -> start(Intent(Intent.ACTION_DIAL, uri))  // shows the number; the person presses call
            "mailto" -> start(Intent(Intent.ACTION_SENDTO, uri))
        }
    }

    private fun start(intent: Intent) {
        try { startActivity(intent) } catch (e: ActivityNotFoundException) { /* no such app on this phone */ }
    }

    override fun onConfigurationChanged(newConfig: Configuration) { super.onConfigurationChanged(newConfig); tellBars() }

    override fun onPause() { super.onPause(); web.onPause() }   // stops the films, saving battery
    override fun onResume() { super.onResume(); web.onResume() }

    override fun onDestroy() {
        (web.parent as? FrameLayout)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    companion object {
        private const val ORIGIN_HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val HOME = "https://$ORIGIN_HOST/assets/web/index.html"
        const val OPEN = "open"
        private val SCREEN = Regex("(t/[a-z0-9]{6,12}|news)")
    }
}
