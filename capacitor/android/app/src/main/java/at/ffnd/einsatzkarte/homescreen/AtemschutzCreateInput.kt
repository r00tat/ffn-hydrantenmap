package at.ffnd.einsatzkarte.homescreen

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Vorschläge für das Popup „Neuer Trupp" (`AtemschutzHints` in
 * src/common/atemschutzWidget.ts). Kommen nur aus der offenen App, nicht per FCM.
 */
data class AtemschutzHints(
    val names: List<String> = emptyList(),
    val feuerwehren: List<String> = emptyList(),
    val einheiten: List<String> = emptyList(),
    val einheit: String? = null,
)

/** Eingabe des Popups „Neuer Trupp" ([AtemschutzCreateActivity]), ohne Android-Views. */
object AtemschutzCreateInput {

    /** So viele Namensfelder hat das Popup: Truppführer und zwei Truppmänner. */
    const val NAME_FIELDS = 3

    fun parseHints(json: String?): AtemschutzHints {
        if (json.isNullOrBlank()) return AtemschutzHints()
        return try {
            val obj = JSONObject(json)
            AtemschutzHints(
                names = strings(obj.optJSONArray("names")),
                feuerwehren = strings(obj.optJSONArray("feuerwehren")),
                einheiten = strings(obj.optJSONArray("einheiten")),
                einheit = obj.optString("einheit", "").trim().ifBlank { null },
            )
        } catch (_: JSONException) {
            AtemschutzHints()
        }
    }

    /** Vorbelegung der Feuerwehr: die des Einsatzes (die App schickt sie zuerst). */
    fun defaultFeuerwehr(hints: AtemschutzHints): String? = hints.feuerwehren.firstOrNull()

    sealed class Result {
        data class Ok(val values: Map<String, Any>) : Result()
        object MissingFeuerwehr : Result()
        object MissingNames : Result()
    }

    /** `values` des Auftrags `anlegen`; geprüft wie im Dialog (Feuerwehr und ein Name). */
    fun values(truppName: String?, feuerwehr: String?, names: List<String?>, einheit: String?): Result {
        val fw = feuerwehr?.trim().orEmpty()
        if (fw.isEmpty()) return Result.MissingFeuerwehr
        val mitglieder = names.mapNotNull { it?.trim()?.takeIf { name -> name.isNotEmpty() } }
        if (mitglieder.isEmpty()) return Result.MissingNames
        val values = linkedMapOf<String, Any>()
        truppName?.trim()?.takeIf { it.isNotEmpty() }?.let { values["truppName"] = it }
        values["feuerwehr"] = fw
        values["mitglieder"] = mitglieder
        einheit?.trim()?.takeIf { it.isNotEmpty() }?.let { values["entsendetAn"] = it }
        return Result.Ok(values)
    }

    private fun strings(array: JSONArray?): List<String> {
        if (array == null) return emptyList()
        return (0 until array.length()).mapNotNull { index ->
            array.optString(index, "").trim().takeIf { it.isNotEmpty() }
        }
    }
}
