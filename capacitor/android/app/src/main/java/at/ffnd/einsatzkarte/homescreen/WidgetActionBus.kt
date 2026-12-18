package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.content.Intent
import at.ffnd.einsatzkarte.MainActivity

/**
 * Brücke zwischen den Widget-Popups und der Web-App (docs/startbildschirm.md,
 * „Aufträge vom Widget"). Antwortet die Web-App nicht binnen [TIMEOUT_MS], öffnet
 * der Aufrufer die App mit dem Auftrag ([Callbacks.onFallback]).
 */
class WidgetActionBus(private val scheduler: Scheduler) {

    fun interface Scheduler {
        fun schedule(delayMs: Long, block: () -> Unit)
    }

    interface Callbacks {
        fun onResult(ok: Boolean, message: String?)
        fun onFallback()
    }

    private val pending = mutableMapOf<String, Callbacks>()

    /** @param deliver gibt den Auftrag an die Web-App; `false` = niemand hört zu. */
    fun dispatch(id: String, deliver: () -> Boolean, callbacks: Callbacks) {
        // Vor dem Zustellen eintragen: Die Antwort kann schneller kommen, als
        // `deliver` zurückkehrt.
        synchronized(this) { pending[id] = callbacks }
        if (!deliver()) {
            synchronized(this) { pending.remove(id) }
            return callbacks.onFallback()
        }
        scheduler.schedule(TIMEOUT_MS) {
            val waiting = synchronized(this) { pending.remove(id) }
            waiting?.onFallback()
        }
    }

    fun complete(id: String, ok: Boolean, message: String?) {
        val waiting = synchronized(this) { pending.remove(id) }
        waiting?.onResult(ok, message)
    }

    companion object {
        const val TIMEOUT_MS = 4_000L
    }
}

/**
 * Rückfall ohne Antwort: die App mit dem Auftrag öffnen. `MainActivity` gibt
 * das Extra an [HomeScreenPlugin] weiter, die Web-App holt es dort ab.
 */
object WidgetActionIntents {
    const val EXTRA = "at.ffnd.einsatzkarte.WIDGET_ACTION"

    fun open(context: Context, requestJson: String): Intent =
        Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(EXTRA, requestJson)
}
