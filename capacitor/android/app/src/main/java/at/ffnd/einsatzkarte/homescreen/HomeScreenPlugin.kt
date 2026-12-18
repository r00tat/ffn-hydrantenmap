package at.ffnd.einsatzkarte.homescreen

import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import at.ffnd.einsatzkarte.R
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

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
}
