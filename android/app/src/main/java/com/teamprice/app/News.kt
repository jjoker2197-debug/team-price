package com.teamprice.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Messages while the app is closed. The phone itself asks the server every 15 minutes (the shortest time Android allows)
 * and only after the person switched messages on. No Google or other push service is involved.
 */
object News {
    private const val FILE = "news"
    private const val WORK = "news"

    fun on(context: Context, token: String, api: String, lang: String) {
        if (token.isEmpty() || !api.startsWith("https://")) return
        val had = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
        had.edit().apply {
            if (had.getString("token", null) != token) clear()  // another person: start from now
            putString("token", token); putString("api", api); putString("lang", lang)
        }.apply()
        val often = PeriodicWorkRequestBuilder<NewsWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, often)
    }

    fun off(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(WORK)
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().clear().apply()
    }

    fun allowed(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

    /** Looks once. True when the server answered. */
    fun look(context: Context): Boolean {
        val mine = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
        val token = mine.getString("token", null) ?: return true
        val api = mine.getString("api", null) ?: return true
        val rows = try {
            fetch("$api/v1/news", token)
        } catch (e: IOException) {
            return false
        } catch (e: JSONException) {
            return false
        }
        if (rows == null) { off(context); return true }  // the account was deleted
        val all = (0 until rows.length()).map { rows.getJSONObject(it) }
        val newest = all.maxOfOrNull { it.getString("id") } ?: ""
        val seen = mine.getString("seen", null)
        mine.edit().putString("seen", maxOf(newest, seen ?: "")).apply()
        // The first look only remembers where we are, so nobody gets a pile of old messages.
        if (seen != null) show(context, all.filter { it.optInt("read") == 0 && it.getString("id") > seen }.sortedBy { it.getString("id") }.takeLast(6), mine.getString("lang", "en") ?: "en")
        return true
    }

    /** The rows, or null when the server does not know this phone any more. */
    private fun fetch(address: String, token: String): JSONArray? {
        val c = URL(address).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 30_000
            c.readTimeout = 75_000  // a free server needs up to a minute to wake
            c.setRequestProperty("Authorization", "Bearer $token")
            if (c.responseCode == 401) return null
            if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
            return JSONArray(c.inputStream.bufferedReader().use { it.readText() })
        } finally {
            c.disconnect()
        }
    }

    private fun show(context: Context, rows: List<JSONObject>, lang: String) {
        if (rows.isEmpty() || !allowed(context)) return
        val files = context.assets
        val say = Sentences(
            files.open("web/js/news.js").bufferedReader().use { it.readText() },
            if (lang == "en") null else try { files.open("web/i18n/$lang.json").bufferedReader().use { it.readText() } } catch (e: IOException) { null })
        val shelf = context.getSystemService(NotificationManager::class.java)
        shelf.createNotificationChannel(NotificationChannel("news", context.getString(R.string.news), NotificationManager.IMPORTANCE_DEFAULT))
        for (row in rows) {
            val text = say.of(row) ?: continue
            val team = row.optString("team_id").takeIf { TEAM.matches(it) }
            val title = row.optJSONObject("names")?.optString(lang)?.takeIf { it.isNotEmpty() } ?: row.optString("title").takeIf { it.isNotEmpty() && it != "null" } ?: context.getString(R.string.app_name)
            val tag = "${row.optString("kind")}-$team"
            val tap = Intent(context, MainActivity::class.java).putExtra(MainActivity.OPEN, if (team != null) "t/$team" else "news")
            shelf.notify(tag, 1, NotificationCompat.Builder(context, "news")
                .setSmallIcon(R.drawable.ic_note).setColor(context.getColor(R.color.green))
                .setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(PendingIntent.getActivity(context, tag.hashCode(), tap, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true).build())
        }
    }

    private val TEAM = Regex("[a-z0-9]{6,12}")
}

class NewsWorker(context: Context, settings: WorkerParameters) : Worker(context, settings) {
    override fun doWork(): Result = if (News.look(applicationContext)) Result.success() else Result.retry()
}
