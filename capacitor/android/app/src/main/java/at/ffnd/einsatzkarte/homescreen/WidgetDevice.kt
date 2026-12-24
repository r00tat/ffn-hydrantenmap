package at.ffnd.einsatzkarte.homescreen

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import java.util.UUID

/**
 * Registrierung dieses Geräts für die Widget-Nachrichten
 * (docs/startbildschirm.md): eine ID je Installation, der FCM-Token und welche
 * Widget-Typen liegen.
 */
object WidgetDevice {
    private const val PREFS = "widget_device"
    private const val KEY_ID = "installation_id"
    private const val KEY_TOKEN = "fcm_token"
    private const val KEY_WATCH_SEEN = "watch_seen"
    private const val DAY_MS = 24L * 60L * 60L * 1000L
    private const val WATCH_WRITE_INTERVAL_MS = DAY_MS
    private const val WATCH_VALID_MS = 30L * DAY_MS

    @Synchronized
    fun installationId(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.getString(KEY_ID, null)?.let { return it }
        val id = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_ID, id).apply()
        return id
    }

    fun token(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TOKEN, "").orEmpty()

    fun saveToken(context: Context, token: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TOKEN, token).apply()
    }

    /**
     * The watch app has asked for something recently (docs/wear-os.md). It shows
     * the teams like the breathing apparatus widget and needs the same messages.
     */
    fun hasWatch(context: Context, nowMs: Long = System.currentTimeMillis()): Boolean =
        nowMs - context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_WATCH_SEEN, 0L) < WATCH_VALID_MS

    /** Called for every request of the watch, so it rarely writes. */
    fun markWatchSeen(context: Context) {
        val now = System.currentTimeMillis()
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (now - prefs.getLong(KEY_WATCH_SEEN, 0L) < WATCH_WRITE_INTERVAL_MS) return
        val isNew = !hasWatch(context, now)
        prefs.edit().putLong(KEY_WATCH_SEEN, now).apply()
        if (isNew) HomeScreenPlugin.notifyRegistrationChanged()
    }

    /** Widget-Typen mit mindestens einem abgelegten Widget; die Uhr zählt für Atemschutz mit. */
    fun widgets(context: Context): List<String> {
        val manager = AppWidgetManager.getInstance(context)
        val types = mutableListOf<String>()
        if (hasWatch(context) ||
            manager.getAppWidgetIds(ComponentName(context, AtemschutzWidgetProvider::class.java)).isNotEmpty()
        ) {
            types += "atemschutz"
        }
        if (manager.getAppWidgetIds(ComponentName(context, ZusagenWidgetProvider::class.java)).isNotEmpty()) {
            types += "zusagen"
        }
        return types
    }
}
