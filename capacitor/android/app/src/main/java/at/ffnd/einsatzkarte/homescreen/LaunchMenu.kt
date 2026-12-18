package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ein Menüpunkt der Web-App als Ziel des Schnellstart-Widgets. Kommt aus
 * `src/common/launchMenu.ts` über [HomeScreenPlugin.updateLaunchMenu].
 */
data class LaunchMenuItem(
    val id: String,
    val label: String,
    val path: String,
    /** SVG-Pfaddaten im 24er-Raster; ohne sie zeichnet [LaunchIcons] ein Ersatzsymbol. */
    val iconPath: String?,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("label", label)
        .put("path", path)
        .apply { if (iconPath != null) put("iconPath", iconPath) }

    companion object {
        /** `null` für unvollständige Einträge oder fremde Pfade. */
        fun fromJson(json: JSONObject?): LaunchMenuItem? {
            if (json == null) return null
            val id = json.optString("id")
            val label = json.optString("label")
            val path = json.optString("path")
            if (id.isBlank() || label.isBlank() || !StartIntents.isOwnPath(path)) return null
            val iconPath = json.optString("iconPath").takeIf { it.isNotBlank() }
            return LaunchMenuItem(id, label, path, iconPath)
        }
    }
}

data class LaunchMenuSection(val title: String, val items: List<LaunchMenuItem>)

/**
 * Das zuletzt von der Web-App übergebene Menü. Leer, solange die App nach
 * der Installation noch nicht angemeldet geöffnet wurde — dann bietet die
 * Auswahl nur die festen Ziele aus [LaunchTarget].
 */
class LaunchMenuStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun save(sections: List<LaunchMenuSection>) {
        prefs.edit { putString(KEY_MENU, toJson(sections).toString()) }
    }

    fun load(): List<LaunchMenuSection> {
        val raw = prefs.getString(KEY_MENU, null) ?: return emptyList()
        return try {
            parse(JSONArray(raw))
        } catch (_: org.json.JSONException) {
            emptyList()
        }
    }

    companion object {
        private const val PREFS = "quick_launch_menu"
        private const val KEY_MENU = "menu"

        /** Liest die Abschnitte und verwirft, was nicht passt. */
        fun parse(sections: JSONArray?): List<LaunchMenuSection> {
            if (sections == null) return emptyList()
            return (0 until sections.length()).mapNotNull { index ->
                val section = sections.optJSONObject(index) ?: return@mapNotNull null
                val items = section.optJSONArray("items") ?: return@mapNotNull null
                val parsed = (0 until items.length()).mapNotNull {
                    LaunchMenuItem.fromJson(items.optJSONObject(it))
                }
                if (parsed.isEmpty()) null
                else LaunchMenuSection(section.optString("title"), parsed)
            }
        }

        fun toJson(sections: List<LaunchMenuSection>): JSONArray = JSONArray().apply {
            sections.forEach { section ->
                put(
                    JSONObject()
                        .put("title", section.title)
                        .put("items", JSONArray().apply { section.items.forEach { put(it.toJson()) } }),
                )
            }
        }
    }
}
