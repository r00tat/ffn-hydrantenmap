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

    /** Widget-Typen mit mindestens einem abgelegten Widget. */
    fun widgets(context: Context): List<String> {
        val manager = AppWidgetManager.getInstance(context)
        val types = mutableListOf<String>()
        if (manager.getAppWidgetIds(ComponentName(context, AtemschutzWidgetProvider::class.java)).isNotEmpty()) {
            types += "atemschutz"
        }
        if (manager.getAppWidgetIds(ComponentName(context, ZusagenWidgetProvider::class.java)).isNotEmpty()) {
            types += "zusagen"
        }
        return types
    }
}
