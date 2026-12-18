package at.ffnd.einsatzkarte.homescreen

import org.json.JSONException
import org.json.JSONObject

/**
 * Stand des Zusagen-Widgets, wie ihn `buildZusagenWidgetState` der TS-Seite
 * baut — am Server für die FCM-Nachricht und in der offenen App für
 * `HomeScreen.updateZusagen`. Die Feldnamen sind der Vertrag mit der TS-Seite;
 * Zeiten in Millisekunden seit 1970. Optionale Felder fehlen, statt `null` zu
 * sein.
 *
 * `firecallId` leer heißt „Kein laufender Alarm" (jüngster Einsatz der Gruppen
 * älter als 24 h oder keiner).
 */
data class ZusagenWidgetState(
    val firecallId: String,
    val firecallName: String,
    val alarmAt: Long,
    val generatedAt: Long,
    val canWrite: Boolean,
    /** Fehlt = keine Einteilungsregeln, „Vorschlag" ausgegraut. */
    val proposeLabel: ProposeLabel?,
    val vehicles: List<ZusagenVehicle>,
    val persons: List<ZusagenPerson>,
    val functions: List<ZusagenFunction>,
    /** Zusagen, die wegen der Größe der Nachricht fehlen (alle ohne Fahrzeug). */
    val more: Int,
) {
    val hasAlarm: Boolean get() = firecallId.isNotBlank()
}

data class ZusagenVehicle(
    val id: String,
    val name: String,
    /** Fertig formatiert, z. B. „1:6  GK MA ATS×2". */
    val summary: String,
    /** Kürzel fehlender Pflichtpositionen, z. B. „GK"; rot im Widget als „GK fehlt". */
    val missing: String? = null,
)

data class ZusagenPerson(
    val id: String,
    val name: String,
    /** Index in [ZusagenWidgetState.vehicles]; `null` = nicht eingeteilt. */
    val vehicle: Int? = null,
    /** Kürzel der Funktion am Fahrzeug. */
    val function: String? = null,
    /** Kurzzeichen der Qualifikationen, z. B. „ATS MA". */
    val qualifications: String? = null,
)

data class ZusagenFunction(val id: String, val short: String)

/** Beschriftung des Vorschlag-Knopfs nach `proposeCrew(...).mode`. */
enum class ProposeLabel(val wire: String) {
    VORSCHLAG("vorschlag"),
    AUFFUELLEN("auffuellen");

    companion object {
        fun fromWire(value: String?): ProposeLabel? = entries.firstOrNull { it.wire == value }
    }
}

/** Zähler im Kopf: „12 Zusagen · 4 ATS · 9/14 eingeteilt". */
data class ZusagenCounts(val zusagen: Int, val ats: Int, val assigned: Int)

/** Eine Zeile der Liste, in der Reihenfolge des Widgets. */
sealed interface ZusagenRow {
    data class Vehicle(val index: Int, val vehicle: ZusagenVehicle, val crew: List<ZusagenPerson>) : ZusagenRow
    /** Überschrift „Noch nicht eingeteilt", mit Anzahl samt [ZusagenWidgetState.more]. */
    data class UnassignedHeader(val count: Int) : ZusagenRow
    data class Person(val person: ZusagenPerson) : ZusagenRow
    data class More(val count: Int) : ZusagenRow
}

object ZusagenWidgetModel {

    /** Solange die Kette am Server läuft (bis 20 min nach dem Alarm), kommt alle 10–30 s ein Stand. */
    const val CHAIN_MS = 20L * 60L * 1000L

    /** Während der Kette gilt der Stand nach 2 min als alt … */
    const val STALE_CHAIN_MS = 2L * 60L * 1000L

    /** … danach erst nach 15 min, wie beim Atemschutz-Widget. */
    const val STALE_MS = 15L * 60L * 1000L

    /** Bis dahin zählt die Zeit seit dem Alarm; danach zeigt das Widget Datum und Uhrzeit. */
    const val ELAPSED_MAX_MS = 24L * 60L * 60L * 1000L

    private const val ATS = "ATS"
    private val QUALIFICATION_SEPARATOR = Regex("""[\s,;/·|+]+""")

    /** Kaputtes JSON → `null`. */
    fun parse(json: String?): ZusagenWidgetState? {
        if (json.isNullOrBlank()) return null
        return try {
            parse(JSONObject(json))
        } catch (_: JSONException) {
            null
        }
    }

    /**
     * Zeilen ohne `id` fallen weg. Ein Fahrzeug-Index außerhalb der Liste
     * gilt als „nicht eingeteilt" — die Person verschwindet so nicht.
     */
    fun parse(obj: JSONObject): ZusagenWidgetState? {
        if (!obj.has("firecallId")) return null
        val vehicles = objects(obj, "vehicles").mapNotNull { row ->
            val id = row.optString("id", "")
            if (id.isBlank()) return@mapNotNull null
            ZusagenVehicle(
                id = id,
                name = row.optString("name", ""),
                summary = row.optString("summary", ""),
                missing = string(row, "missing")?.takeIf { it.isNotBlank() },
            )
        }
        val persons = objects(obj, "persons").mapNotNull { row ->
            val id = row.optString("id", "")
            if (id.isBlank()) return@mapNotNull null
            ZusagenPerson(
                id = id,
                name = row.optString("name", ""),
                vehicle = long(row, "v")?.toInt()?.takeIf { it in vehicles.indices },
                function = string(row, "f")?.takeIf { it.isNotBlank() },
                qualifications = string(row, "q")?.takeIf { it.isNotBlank() },
            )
        }
        val functions = objects(obj, "functions").mapNotNull { row ->
            val id = row.optString("id", "")
            if (id.isBlank()) null else ZusagenFunction(id, row.optString("short", "").ifBlank { id })
        }
        return ZusagenWidgetState(
            firecallId = obj.optString("firecallId", "").trim(),
            firecallName = obj.optString("firecallName", ""),
            alarmAt = long(obj, "alarmAt") ?: 0L,
            generatedAt = long(obj, "generatedAt") ?: 0L,
            canWrite = obj.optBoolean("canWrite", false),
            proposeLabel = ProposeLabel.fromWire(string(obj, "proposeLabel")),
            vehicles = vehicles,
            persons = persons,
            functions = functions,
            more = (long(obj, "more") ?: 0L).toInt().coerceAtLeast(0),
        )
    }

    private fun objects(obj: JSONObject, key: String): List<JSONObject> {
        val array = obj.optJSONArray(key) ?: return emptyList()
        return (0 until array.length()).mapNotNull { array.optJSONObject(it) }
    }

    /** Zahl oder `null` — `optLong` allein machte aus „fehlt" eine 0. */
    private fun long(obj: JSONObject, key: String): Long? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val value = obj.optDouble(key, Double.NaN)
        return if (value.isNaN() || value.isInfinite()) null else value.toLong()
    }

    private fun string(obj: JSONObject, key: String): String? =
        if (!obj.has(key) || obj.isNull(key)) null else obj.optString(key)

    /** Ob die Qualifikationen „ATS" als eigenes Kürzel enthalten (nicht „ATSL"). */
    fun isAts(person: ZusagenPerson): Boolean =
        person.qualifications.orEmpty()
            .split(QUALIFICATION_SEPARATOR)
            .any { it.equals(ATS, ignoreCase = true) }

    /**
     * Die weggelassenen Zusagen ([ZusagenWidgetState.more]) sind alle ohne
     * Fahrzeug; sie zählen zu den Zusagen, aber nicht zu ATS (unbekannt).
     */
    fun counts(state: ZusagenWidgetState): ZusagenCounts = ZusagenCounts(
        zusagen = state.persons.size + state.more,
        ats = state.persons.count { isAts(it) },
        assigned = state.persons.count { it.vehicle != null },
    )

    /** Fahrzeuge in der gelieferten Reihenfolge, dann wer noch ohne Fahrzeug ist. */
    fun rows(state: ZusagenWidgetState): List<ZusagenRow> {
        if (!state.hasAlarm) return emptyList()
        val rows = mutableListOf<ZusagenRow>()
        state.vehicles.forEachIndexed { index, vehicle ->
            rows += ZusagenRow.Vehicle(index, vehicle, state.persons.filter { it.vehicle == index })
        }
        val unassigned = state.persons.filter { it.vehicle == null }
        if (unassigned.isNotEmpty() || state.more > 0) {
            rows += ZusagenRow.UnassignedHeader(unassigned.size + state.more)
            unassigned.forEach { rows += ZusagenRow.Person(it) }
            if (state.more > 0) rows += ZusagenRow.More(state.more)
        }
        return rows
    }

    /** Läuft die Uhr seit dem Alarm? Ältere Einsätze bleiben stehen, nur ohne Uhr. */
    fun countsElapsed(state: ZusagenWidgetState, nowMs: Long): Boolean =
        state.hasAlarm && state.alarmAt > 0 && nowMs - state.alarmAt <= ELAPSED_MAX_MS

    private fun chainActive(state: ZusagenWidgetState, nowMs: Long): Boolean =
        state.alarmAt > 0 && nowMs < state.alarmAt + CHAIN_MS

    /**
     * Veraltet: älter als 2 min, solange die Kette läuft (bis 20 min nach
     * dem Alarm), sonst älter als 15 min.
     */
    fun isStale(state: ZusagenWidgetState, nowMs: Long): Boolean {
        if (state.generatedAt <= 0) return false
        val limit = if (chainActive(state, nowMs)) STALE_CHAIN_MS else STALE_MS
        return nowMs - state.generatedAt >= limit
    }

    /**
     * Nächster Zeitpunkt, zu dem sich [isStale] ändern kann: Ablauf der 2 min,
     * Ende der Kette (Grenze springt auf 15 min) oder Ablauf der 15 min.
     */
    fun nextRender(state: ZusagenWidgetState, nowMs: Long): Long? {
        if (state.generatedAt <= 0) return null
        val candidates = mutableListOf(state.generatedAt + STALE_MS)
        if (state.alarmAt > 0) {
            val chainEnd = state.alarmAt + CHAIN_MS
            candidates += chainEnd
            val chainStale = state.generatedAt + STALE_CHAIN_MS
            if (chainStale < chainEnd) candidates += chainStale
        }
        return candidates.filter { it > nowMs }.minOrNull()
    }

    /**
     * Ob eine FCM-Nachricht den gespeicherten Stand ersetzt. Das Widget folgt
     * dem jüngsten Alarm der Gruppen, nicht einem in der App gewählten
     * Einsatz:
     * - derselbe Einsatz oder „kein Alarm": älter als der Stand → verworfen
     *   (FCM hält die Reihenfolge nicht zugesichert ein);
     * - ein anderer Einsatz: nur, wenn sein Alarm nicht älter ist — eine
     *   noch laufende Kette eines früheren Alarms verdrängt den neuen nicht.
     */
    fun acceptsPush(current: ZusagenWidgetState?, incoming: ZusagenWidgetState): Boolean {
        if (current == null || !current.hasAlarm && incoming.hasAlarm) return true
        if (!incoming.hasAlarm || current.firecallId == incoming.firecallId) {
            return incoming.generatedAt >= current.generatedAt
        }
        return incoming.alarmAt >= current.alarmAt
    }

    /** `revoked` löscht den Stand, wenn er zum genannten Einsatz gehört (oder keiner genannt ist). */
    fun revokes(current: ZusagenWidgetState?, firecallId: String): Boolean =
        current == null || firecallId.isBlank() || !current.hasAlarm || current.firecallId == firecallId

    /** Funktion, die im Popup vorgewählt ist: nach dem Kürzel der Person. */
    fun currentFunction(state: ZusagenWidgetState, person: ZusagenPerson): ZusagenFunction? {
        val short = person.function ?: return null
        return state.functions.firstOrNull { it.short == short }
            ?: state.functions.firstOrNull { it.id == short }
    }
}
