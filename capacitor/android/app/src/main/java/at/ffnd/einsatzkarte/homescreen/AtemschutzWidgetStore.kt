package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import androidx.core.content.edit

/**
 * Ablage des Atemschutz-Widget-Stands (docs/startbildschirm.md). Gezeichnet
 * wird immer von hier, ohne auf das Netz zu warten.
 *
 * - `state`: JSON des letzten Stands, aus der offenen App oder per FCM.
 * - `firecallId`: der Einsatz, den die App zuletzt gemeldet hat. Nachrichten
 *   eines anderen Einsatzes (alte Registrierung) werden verworfen.
 * - `progress_<appWidgetId>`: ob dieses Widget den Fortschrittsbalken zeigt.
 * - `hints`: Vorschläge für das Popup „Neuer Trupp", nur aus der offenen App.
 */
class AtemschutzWidgetStore(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Stand aus der offenen App: gilt immer und legt den Einsatz fest. */
    @Synchronized
    fun save(stateJson: String): Boolean {
        val state = AtemschutzWidgetModel.parse(stateJson) ?: return false
        prefs.edit {
            putString(KEY_STATE, stateJson)
            putString(KEY_FIRECALL, state.firecallId)
        }
        return true
    }

    /** Stand aus einer FCM-Nachricht (WidgetFcmService). */
    @Synchronized
    fun applyPush(firecallId: String, payload: String, revoked: Boolean) {
        val reported = prefs.getString(KEY_FIRECALL, null)
        val current = load()
        if (revoked) {
            if (AtemschutzWidgetModel.revokes(reported, current, firecallId)) {
                prefs.edit {
                    remove(KEY_STATE)
                    remove(KEY_FIRECALL)
                }
            }
            return
        }
        val incoming = AtemschutzWidgetModel.parse(payload) ?: return
        // Hülle und Nutzlast müssen denselben Einsatz nennen.
        if (firecallId.isNotBlank() && incoming.firecallId != firecallId) return
        if (!AtemschutzWidgetModel.acceptsPush(reported, current, incoming)) return
        prefs.edit {
            putString(KEY_STATE, payload)
            if (reported.isNullOrBlank()) putString(KEY_FIRECALL, incoming.firecallId)
        }
    }

    /**
     * State the watch has asked the server for. [before] is the state when the
     * request started: whatever arrived since then is newer and stays.
     *
     * @return `false` if [stateJson] is not a state of [firecallId]
     */
    @Synchronized
    fun saveRefreshed(firecallId: String, before: String?, stateJson: String): Boolean {
        if (AtemschutzWidgetModel.parse(stateJson)?.firecallId != firecallId) return false
        return loadJson(firecallId) != before || save(stateJson)
    }

    /** Vorschläge für „Neuer Trupp"; `false` bei kaputtem JSON. */
    fun saveHints(json: String): Boolean {
        if (json.isBlank()) return false
        prefs.edit { putString(KEY_HINTS, json) }
        return true
    }

    fun loadHints(): AtemschutzHints = AtemschutzCreateInput.parseHints(prefs.getString(KEY_HINTS, null))

    fun load(): AtemschutzWidgetState? = AtemschutzWidgetModel.parse(prefs.getString(KEY_STATE, null))

    /** The state for the watch, only if it belongs to [firecallId]. */
    fun loadJson(firecallId: String): String? =
        prefs.getString(KEY_STATE, null)?.takeIf { AtemschutzWidgetModel.parse(it)?.firecallId == firecallId }

    fun showProgress(appWidgetId: Int): Boolean = prefs.getBoolean(progressKey(appWidgetId), false)

    fun setShowProgress(appWidgetId: Int, value: Boolean) {
        prefs.edit { putBoolean(progressKey(appWidgetId), value) }
    }

    fun remove(appWidgetId: Int) {
        prefs.edit { remove(progressKey(appWidgetId)) }
    }

    /** Kein Atemschutz-Widget mehr: Der Stand braucht niemand. */
    fun clear() {
        prefs.edit {
            remove(KEY_STATE)
            remove(KEY_FIRECALL)
            remove(KEY_HINTS)
        }
    }

    private fun progressKey(appWidgetId: Int) = "progress_$appWidgetId"

    private companion object {
        const val PREFS = "atemschutz_widget"
        const val KEY_STATE = "state"
        const val KEY_FIRECALL = "firecallId"
        const val KEY_HINTS = "hints"
    }
}
