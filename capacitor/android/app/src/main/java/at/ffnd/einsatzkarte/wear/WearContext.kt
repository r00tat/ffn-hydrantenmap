package at.ffnd.einsatzkarte.wear

import android.content.Context
import androidx.core.content.edit
import at.ffnd.einsatzkarte.wearlink.WearFirecall
import org.json.JSONArray
import org.json.JSONObject

/** What the page knows and the phone needs for the watch, see `wearContext.ts`. */
data class WearContext(
    val firestoreDb: String,
    val creator: String,
    val canWrite: Boolean,
    val firecall: WearFirecall,
    val radiacode: Device?,
    val gas: Device?,
) {
    /** @param layer fields of the layer document, as the page would create it */
    data class Device(val deviceLabel: String, val layer: Map<String, Any>)

    companion object {
        fun parse(text: String): WearContext? {
            val json = runCatching { JSONObject(text) }.getOrNull() ?: return null
            val firecall = json.optJSONObject("firecall") ?: return null
            val id = firecall.optString("id").ifEmpty { return null }
            return WearContext(
                firestoreDb = json.optString("firestoreDb"),
                creator = json.optString("creator"),
                canWrite = json.optBoolean("canWrite"),
                firecall = WearFirecall(
                    id = id,
                    name = firecall.optString("name"),
                    startedAt = firecall.time("startedAt"),
                    endedAt = firecall.time("endedAt"),
                ),
                radiacode = json.optJSONObject("radiacode")?.let(::device),
                gas = json.optJSONObject("gas")?.let(::device),
            )
        }

        private fun JSONObject.time(key: String): Long? = if (isNull(key)) null else optLong(key)

        private fun device(json: JSONObject): Device? =
            json.optJSONObject("layer")?.let { Device(json.optString("deviceLabel"), toMap(it)) }

        private fun toMap(json: JSONObject): Map<String, Any> =
            json.keys().asSequence().filterNot(json::isNull)
                .associateWith { toFirestore(json.get(it)) }

        private fun toFirestore(value: Any): Any = when (value) {
            is JSONObject -> toMap(value)
            is JSONArray -> (0 until value.length()).filterNot(value::isNull).map { toFirestore(value.get(it)) }
            else -> value
        }
    }
}

/** Survives the end of the process: the watch may ask while the app is closed. */
class WearContextStore(context: Context) {
    private val prefs =
        context.applicationContext.getSharedPreferences("wear_context", Context.MODE_PRIVATE)

    fun load(): WearContext? = prefs.getString(KEY, null)?.let(WearContext::parse)

    fun save(json: String) = prefs.edit { putString(KEY, json) }

    fun clear() = prefs.edit { clear() }

    private companion object {
        const val KEY = "context"
    }
}
