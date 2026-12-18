package at.ffnd.einsatzkarte.homescreen

import android.content.Context

/**
 * Ablage des Atemschutz-Widget-Stands. Noch leer: Speichern und Lesen folgen
 * mit dem Widget selbst.
 */
@Suppress("unused")
class AtemschutzWidgetStore(private val context: Context) {
    @Suppress("UNUSED_PARAMETER")
    fun applyPush(firecallId: String, payload: String, revoked: Boolean) {
        // Phase B: Stand aus der FCM-Nachricht übernehmen.
    }
}
