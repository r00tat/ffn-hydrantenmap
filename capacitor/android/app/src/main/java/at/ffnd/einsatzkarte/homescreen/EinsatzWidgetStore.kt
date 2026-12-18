package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit

/**
 * Letzter bekannter Stand des Einsatz-Widgets in den SharedPreferences.
 *
 * Das Widget rendert ausschließlich von hier: Ein Widget-Update darf nicht
 * auf das Netz warten, und ohne Netz bleibt der letzte Stand sichtbar — mit
 * „Stand hh:mm" darunter, damit niemand einen alten Stand für aktuell hält.
 */
class EinsatzWidgetStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun load(): EinsatzWidgetData? {
        val id = prefs.getString(KEY_ID, null) ?: return null
        return EinsatzWidgetData(
            id = id,
            name = prefs.getString(KEY_NAME, "").orEmpty(),
            art = prefs.getString(KEY_ART, "einsatz").orEmpty(),
            description = prefs.getString(KEY_DESCRIPTION, "").orEmpty(),
            dateMs = prefs.getLong(KEY_DATE, NONE).takeIf { it != NONE },
            abrueckenMs = prefs.getLong(KEY_ABRUECKEN, NONE).takeIf { it != NONE },
            updatedAtMs = prefs.getLong(KEY_UPDATED, 0L),
        )
    }

    fun save(data: EinsatzWidgetData) {
        prefs.edit {
            putString(KEY_ID, data.id)
            putString(KEY_NAME, data.name)
            putString(KEY_ART, data.art)
            putString(KEY_DESCRIPTION, data.description)
            putLong(KEY_DATE, data.dateMs ?: NONE)
            putLong(KEY_ABRUECKEN, data.abrueckenMs ?: NONE)
            putLong(KEY_UPDATED, data.updatedAtMs)
        }
    }

    /**
     * Firestore-Datenbank (`NEXT_PUBLIC_FIRESTORE_DB`, leer = default). `null`,
     * solange die App sie noch nie übergeben hat — dann weiß das Widget nicht,
     * ob es gegen dev oder prod lesen soll, und liest gar nicht.
     */
    var firestoreDb: String?
        get() = prefs.getString(KEY_DB, null)
        set(value) {
            prefs.edit { putString(KEY_DB, value) }
        }

    companion object {
        private const val PREFS = "einsatz_widget"
        private const val NONE = Long.MIN_VALUE
        private const val KEY_ID = "id"
        private const val KEY_NAME = "name"
        private const val KEY_ART = "art"
        private const val KEY_DESCRIPTION = "description"
        private const val KEY_DATE = "dateMs"
        private const val KEY_ABRUECKEN = "abrueckenMs"
        private const val KEY_UPDATED = "updatedAtMs"
        private const val KEY_DB = "firestoreDb"
    }
}
