package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import androidx.core.content.edit

/**
 * Ablage des Zusagen-Widget-Stands (docs/startbildschirm.md). Gezeichnet wird
 * immer von hier, ohne auf das Netz zu warten. Anders als beim
 * Atemschutz-Widget legt die App keinen Einsatz fest: Das Widget folgt dem
 * jüngsten Alarm der Gruppen ([ZusagenWidgetModel.acceptsPush]).
 */
class ZusagenWidgetStore(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Stand aus der offenen App: gilt immer. */
    @Synchronized
    fun save(stateJson: String): Boolean {
        ZusagenWidgetModel.parse(stateJson) ?: return false
        prefs.edit { putString(KEY_STATE, stateJson) }
        return true
    }

    /** Stand aus einer FCM-Nachricht (WidgetFcmService). */
    @Synchronized
    fun applyPush(firecallId: String, payload: String, revoked: Boolean) {
        val current = load()
        if (revoked) {
            if (ZusagenWidgetModel.revokes(current, firecallId)) prefs.edit { remove(KEY_STATE) }
            return
        }
        val incoming = ZusagenWidgetModel.parse(payload) ?: return
        // Hülle und Nutzlast müssen denselben Einsatz nennen.
        if (firecallId.isNotBlank() && incoming.firecallId != firecallId) return
        if (!ZusagenWidgetModel.acceptsPush(current, incoming)) return
        prefs.edit { putString(KEY_STATE, payload) }
    }

    fun load(): ZusagenWidgetState? = ZusagenWidgetModel.parse(prefs.getString(KEY_STATE, null))

    /** Kein Zusagen-Widget mehr: Der Stand braucht niemand. */
    fun clear() {
        prefs.edit { remove(KEY_STATE) }
    }

    private companion object {
        const val PREFS = "zusagen_widget"
        const val KEY_STATE = "state"
    }
}
