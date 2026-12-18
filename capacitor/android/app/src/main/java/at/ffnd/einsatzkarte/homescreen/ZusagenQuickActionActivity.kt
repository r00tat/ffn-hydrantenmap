package at.ffnd.einsatzkarte.homescreen

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import android.widget.Toast
import at.ffnd.einsatzkarte.R
import com.getcapacitor.JSObject
import java.util.UUID

/**
 * Knöpfe „Vorschlag" und „Aktualisieren" am Zusagen-Widget: Auftrag ohne
 * Popup, Ergebnis als Toast. Kein Rückgängig — korrigiert wird im Widget oder
 * in der App.
 *
 * Eine unsichtbare Activity statt eines Broadcasts, weil der Rückfall
 * ([WidgetActionBus.Callbacks.onFallback]) die App aus dem Vordergrund
 * starten muss; ein Receiver dürfte das nach Ablauf der Klick-Freigabe nicht
 * mehr. Das Fenster lässt Berührungen durch, der Startbildschirm bleibt
 * bedienbar, bis die Antwort da ist (höchstens [WidgetActionBus.TIMEOUT_MS]).
 */
class ZusagenQuickActionActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        )
        if (savedInstanceState != null) {
            // Neu erzeugt (Drehung o. Ä.): Der Auftrag läuft schon.
            finish()
            return
        }
        val action = intent?.getStringExtra(EXTRA_ACTION)
        val state = ZusagenWidgetStore(this).load()
        when (action) {
            ZusagenActionInput.ACTION_PROPOSE -> {
                if (state == null || !state.hasAlarm || !state.canWrite || state.proposeLabel == null) {
                    finish()
                    return
                }
                dispatch(action, state.firecallId)
            }
            ZusagenActionInput.ACTION_REFRESH -> {
                val firecallId = state?.firecallId.orEmpty()
                if (firecallId.isBlank()) {
                    // Kein Alarm im Stand: Der Auftrag braucht einen Einsatz.
                    // Die geöffnete App schreibt den Stand selbst (ZusagenWidgetSync).
                    startActivity(StartIntents.forPath(this, ZusagenWidgetProvider.PATH_EINTEILUNG))
                    finishQuietly()
                    return
                }
                dispatch(action, firecallId)
            }
            else -> finish()
        }
    }

    private fun dispatch(action: String, firecallId: String) {
        val requestId = UUID.randomUUID().toString()
        val request = JSObject()
        request.put("id", requestId)
        request.put("type", ZusagenActionInput.WIDGET_TYPE)
        request.put("firecallId", firecallId)
        request.put("action", action)
        request.put("targetId", "")
        request.put("values", JSObject())

        if (action == ZusagenActionInput.ACTION_PROPOSE) {
            Toast.makeText(applicationContext, R.string.widget_zusagen_proposing, Toast.LENGTH_SHORT).show()
        }
        HomeScreenPlugin.bus.dispatch(
            id = requestId,
            deliver = { HomeScreenPlugin.active?.deliverWidgetAction(request) ?: false },
            callbacks = object : WidgetActionBus.Callbacks {
                override fun onResult(ok: Boolean, message: String?) = runOnUiThread {
                    showResult(action, ok, message)
                }

                override fun onFallback() = runOnUiThread {
                    val app = applicationContext
                    app.startActivity(WidgetActionIntents.open(app, ZusagenActionInput.WIDGET_TYPE, request.toString()))
                    Toast.makeText(app, R.string.widget_action_opening_app, Toast.LENGTH_SHORT).show()
                    finishQuietly()
                }
            },
        )
    }

    /** Vorschlag: Meldung der Web-App immer; Aktualisieren: nur bei einem Fehler. */
    private fun showResult(action: String, ok: Boolean, message: String?) {
        val text = message?.takeIf { it.isNotBlank() }
        val shown = when {
            text != null && (action == ZusagenActionInput.ACTION_PROPOSE || !ok) -> text
            !ok -> getString(R.string.widget_action_failed)
            else -> null
        }
        if (shown != null) Toast.makeText(applicationContext, shown, Toast.LENGTH_LONG).show()
        finishQuietly()
    }

    private fun finishQuietly() {
        if (!isFinishing && !isDestroyed) {
            finish()
            @Suppress("DEPRECATION") // overrideActivityTransition erst ab API 34
            overridePendingTransition(0, 0)
        }
    }

    companion object {
        const val EXTRA_ACTION = "action"

        /** @param requestCode je Widget und Knopf verschieden. */
        fun pending(context: Context, action: String, requestCode: Int): PendingIntent =
            PendingIntent.getActivity(
                context,
                requestCode,
                Intent(context, ZusagenQuickActionActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
                    .putExtra(EXTRA_ACTION, action),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
    }
}
