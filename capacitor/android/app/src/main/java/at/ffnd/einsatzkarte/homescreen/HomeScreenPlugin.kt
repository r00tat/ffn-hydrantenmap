package at.ffnd.einsatzkarte.homescreen

import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import at.ffnd.einsatzkarte.R
import at.ffnd.einsatzkarte.wear.WearStatePush
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Brücke der Web-App zum Startbildschirm (`src/lib/nativeHomeScreen.ts`):
 * Stand des Einsatz-Widgets übergeben und Shortcuts anheften, etwa ein
 * einzelnes Fahrzeug im Fahrtenbuch.
 */
@CapacitorPlugin(name = "HomeScreen")
class HomeScreenPlugin : Plugin() {

    @PluginMethod
    fun updateEinsatz(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) return call.reject("id required")
        val store = EinsatzWidgetStore(context)
        store.firestoreDb = call.getString("firestoreDb").orEmpty()
        store.save(
            EinsatzWidgetData(
                id = id,
                name = call.getString("name").orEmpty(),
                art = call.getString("art") ?: "einsatz",
                description = call.getString("description").orEmpty(),
                dateMs = millis(call, "dateMs"),
                abrueckenMs = millis(call, "abrueckenMs"),
                updatedAtMs = System.currentTimeMillis(),
            ),
        )
        EinsatzWidgetProvider.renderAll(context)
        call.resolve()
    }

    /**
     * Menü der Web-App als Auswahl des Schnellstart-Widgets
     * (`src/common/launchMenu.ts`). Unpassende Einträge fallen still weg.
     */
    @PluginMethod
    fun updateLaunchMenu(call: PluginCall) {
        val sections = LaunchMenuStore.parse(call.getArray("sections"))
        LaunchMenuStore(context).save(sections)
        QuickLaunchWidgetProvider.refreshFromMenu(context, sections)
        call.resolve()
    }

    @PluginMethod
    fun isPinShortcutSupported(call: PluginCall) {
        call.resolve(
            JSObject().put("supported", ShortcutManagerCompat.isRequestPinShortcutSupported(context)),
        )
    }

    @PluginMethod
    fun pinShortcut(call: PluginCall) {
        val id = call.getString("id")
        val label = call.getString("label")
        val path = call.getString("path")
        if (id.isNullOrBlank() || label.isNullOrBlank()) return call.reject("id and label required")
        if (!StartIntents.isOwnPath(path)) return call.reject("path must be a path of the app")
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(context)) {
            return call.reject("pin shortcuts not supported by the launcher")
        }
        val shortcut = ShortcutInfoCompat.Builder(context, id)
            .setShortLabel(label)
            .setLongLabel(label)
            .setIcon(IconCompat.createWithResource(context, iconFor(path!!)))
            .setIntent(StartIntents.forPath(context, path))
            .build()
        // Der Launcher fragt selbst nach; abgelehnt wird dort, nicht hier.
        ShortcutManagerCompat.requestPinShortcut(context, shortcut, null)
        call.resolve()
    }

    /** Symbol nach Bereich: Fahrtenbuch-Seiten zeigen das Auto. */
    private fun iconFor(path: String): Int = when {
        path.startsWith("/fahrtenbuch") -> R.drawable.ic_shortcut_fahrtenbuch
        path.startsWith("/geraete") -> R.drawable.ic_shortcut_lager
        path.startsWith("/einteilung") -> R.drawable.ic_shortcut_einteilung
        else -> R.drawable.ic_shortcut_map
    }

    /** Zahlen kommen aus JSON als Double; fehlend → null. */
    private fun millis(call: PluginCall, key: String): Long? =
        if (call.data.has(key) && !call.data.isNull(key)) call.data.optDouble(key).toLong() else null

    override fun load() {
        active = this
    }

    override fun handleOnDestroy() {
        if (active === this) active = null
    }

    /**
     * Registrierung für die Widget-Nachrichten (docs/startbildschirm.md,
     * „Natives FCM und Registrierung").
     */
    @PluginMethod
    fun getWidgetRegistration(call: PluginCall) {
        val ctx = context
        val token = WidgetDevice.token(ctx)
        if (token.isEmpty()) {
            // Erster Start: Den Token liefert FCM asynchron; danach meldet
            // `widgetRegistrationChanged`, und die Web-App fragt erneut.
            try {
                FirebaseMessaging.getInstance().token
                    .addOnSuccessListener { fresh ->
                        if (!fresh.isNullOrEmpty()) {
                            WidgetDevice.saveToken(ctx, fresh)
                            notifyRegistrationChanged()
                        }
                    }
                    .addOnFailureListener { error -> Log.w(TAG, "FCM token unavailable", error) }
            } catch (error: IllegalStateException) {
                // Firebase ohne google-services.json nicht eingerichtet.
                Log.w(TAG, "FirebaseMessaging unavailable", error)
            }
        }
        call.resolve(
            JSObject()
                .put("installationId", WidgetDevice.installationId(ctx))
                .put("token", token)
                .put("widgets", JSArray(WidgetDevice.widgets(ctx))),
        )
    }

    /**
     * Stand des Atemschutz-Widgets aus der offenen App (`AtemschutzWidgetSync`,
     * `buildAtemschutzWidgetState`). Er gilt sofort und legt den Einsatz fest,
     * dessen FCM-Nachrichten das Widget danach annimmt.
     */
    @PluginMethod
    fun updateAtemschutz(call: PluginCall) {
        val state = call.getObject("state") ?: return call.reject("state required")
        if (!AtemschutzWidgetStore(context).save(state.toString())) return call.reject("invalid state")
        AtemschutzWidgetProvider.renderAll(context)
        WearStatePush.push(context)
        call.resolve()
    }

    /**
     * Vorschläge für das Popup „Neuer Trupp" aus der offenen App
     * (`AtemschutzHintsSender`). Nicht per FCM: zu groß und kaum veränderlich.
     */
    @PluginMethod
    fun updateAtemschutzHints(call: PluginCall) {
        val hints = call.getObject("hints") ?: return call.reject("hints required")
        if (!AtemschutzWidgetStore(context).saveHints(hints.toString())) return call.reject("invalid hints")
        call.resolve()
    }

    /**
     * Stand des Zusagen-Widgets aus der offenen App (`ZusagenWidgetSync`,
     * `buildZusagenWidgetState`). Gilt immer; das Widget folgt danach wieder
     * den FCM-Nachrichten des jüngsten Alarms.
     */
    @PluginMethod
    fun updateZusagen(call: PluginCall) {
        val state = call.getObject("state") ?: return call.reject("state required")
        if (!ZusagenWidgetStore(context).save(state.toString())) return call.reject("invalid state")
        ZusagenWidgetProvider.renderAll(context)
        call.resolve()
    }

    /** Antwort der Web-App auf einen Auftrag ([WidgetActionBus.complete]). */
    @PluginMethod
    fun completeWidgetAction(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) return call.reject("id required")
        bus.complete(id, call.getBoolean("ok") ?: false, call.getString("message"))
        call.resolve()
    }

    /** Auftrag, mit dem die App gestartet wurde; danach ist er verbraucht. */
    @PluginMethod
    fun takePendingWidgetAction(call: PluginCall) {
        val request = pendingStartAction
        pendingStartAction = null
        call.resolve(if (request != null) JSObject().put("request", request) else JSObject())
    }

    /**
     * Für [WidgetActionBus]: `false`, wenn die Web-App nicht zuhört. Die Prüfung
     * bleibt synchron für den Rückgabewert; das Ereignis selbst geht wie bei
     * [emitRegistrationChanged] über den Main-Thread an das WebView.
     */
    fun deliverWidgetAction(request: JSObject): Boolean {
        if (!hasListeners(EVENT_WIDGET_ACTION)) return false
        bridge?.executeOnMainThread {
            notifyListeners(EVENT_WIDGET_ACTION, request)
        } ?: return false
        return true
    }

    /**
     * Gibt den Startauftrag sofort weiter, wenn die Web-App schon zuhört.
     * Sonst bleibt er liegen, bis sie ihn mit `takePendingWidgetAction` holt.
     * `fromStart` sagt der Web-App, dass der Auftrag über den Rückfall kam und
     * sie das Ergebnis als Snackbar zeigen soll — das Popup ist da schon zu.
     */
    fun notifyPendingStartAction() {
        val request = pendingStartAction ?: return
        val event = JSObject(request.toString()).put("fromStart", true)
        if (deliverWidgetAction(event)) pendingStartAction = null
    }

    private fun emitRegistrationChanged() {
        // Kommt auch aus dem FCM-Dienst (eigener Thread); die Antwort an das
        // WebView muss auf dem Main-Thread laufen.
        bridge?.executeOnMainThread {
            notifyListeners(EVENT_REGISTRATION_CHANGED, JSObject())
        }
    }

    companion object {
        private const val TAG = "HomeScreenPlugin"
        private const val EVENT_WIDGET_ACTION = "widgetAction"
        private const val EVENT_REGISTRATION_CHANGED = "widgetRegistrationChanged"

        /** Das geladene Plugin der laufenden App, sonst `null`. */
        @JvmStatic
        @Volatile
        var active: HomeScreenPlugin? = null

        /** Auftrag, mit dem die App gestartet wurde (MainActivity, Extra WIDGET_ACTION). */
        @JvmStatic
        @Volatile
        var pendingStartAction: JSObject? = null

        val bus = WidgetActionBus { delayMs, block ->
            Handler(Looper.getMainLooper()).postDelayed(block, delayMs)
        }

        @JvmStatic
        fun notifyRegistrationChanged() {
            active?.emitRegistrationChanged()
        }
    }
}
