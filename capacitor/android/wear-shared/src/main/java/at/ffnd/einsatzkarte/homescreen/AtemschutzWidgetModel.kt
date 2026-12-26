package at.ffnd.einsatzkarte.homescreen

import org.json.JSONException
import org.json.JSONObject

/**
 * Stand des Atemschutz-Widgets, wie ihn `buildAtemschutzWidgetState`
 * (src/common/atemschutzWidget.ts) baut — am Server für die FCM-Nachricht und
 * in der offenen App für `HomeScreen.updateAtemschutz`. Die Feldnamen sind der
 * Vertrag mit der TS-Seite; Zeiten in Millisekunden seit 1970.
 */
data class AtemschutzWidgetState(
    val firecallId: String,
    val firecallName: String,
    val generatedAt: Long,
    val canWrite: Boolean,
    val more: Int,
    val trupps: List<AtemschutzWidgetTrupp>,
)

data class AtemschutzWidgetTrupp(
    val id: String,
    val name: String,
    val status: TruppStatus,
    val abmarschAt: Long? = null,
    /** Gerechneter Rückzug, Ziel des Countdowns. */
    val rueckzugAt: Long? = null,
    /** Angetretener Rückzug; dann gibt es keine Zeitpunkte für die Farbe. */
    val rueckzugSeit: Long? = null,
    /** Running pause, a status of its own for the user. */
    val pausiertSeit: Long? = null,
    /** First report of the arrival; only for the watch. */
    val amZielSeit: Long? = null,
    val achtungAt: Long? = null,
    val kritischAt: Long? = null,
    /** Zum Zeitpunkt `generatedAt`. */
    val dringlichkeit: WidgetColor? = null,
    /** Letzter Messpunkt; im Einsatz der Ausgangspunkt der Fortschreibung. */
    val druck: Int? = null,
    val druckAt: Long? = null,
    /** Vermuteter Druck zu `generatedAt` (Pausen schon abgezogen), nur im Einsatz. */
    val vermutet: Int? = null,
    /** Maßgeblicher Verbrauch in bar/min; fehlt in einer Pause. */
    val barProMin: Double? = null,
    val ziel: String? = null,
    /** Verbrauch in Prozent (0–100) zum Zeitpunkt `generatedAt`. */
    val fortschritt: Int? = null,
    /** Ready at the staging area, not with a unit; only for the watch. */
    val atAssp: Boolean = false,
)

/** Status eines Trupps (`TruppStatus` in src/common/atemschutz.ts) ohne `abgemeldet`. */
enum class TruppStatus(val wire: String) {
    BEREIT("bereit"),
    ZUGETEILT("zugeteilt"),
    IM_EINSATZ("imEinsatz"),
    ZURUECK("zurueck");

    companion object {
        fun fromWire(value: String?): TruppStatus? = entries.firstOrNull { it.wire == value }
    }
}

/** Farbe des Punkts; die ersten vier entsprechen `Dringlichkeit` der TS-Seite. */
enum class WidgetColor(val wire: String?) {
    OK("ok"),
    ACHTUNG("achtung"),
    KRITISCH("kritisch"),
    UEBERSCHRITTEN("ueberschritten"),
    NEUTRAL(null);

    companion object {
        fun fromWire(value: String?): WidgetColor? =
            if (value == null) null else entries.firstOrNull { it.wire == value }
    }
}

/** Knöpfe je Trupp; `wire` ist `action` im Auftrag (src/common/widgetAction.ts). */
enum class TruppAction(val wire: String) {
    ABMARSCH("abmarsch"),
    DRUCKABFRAGE("druckabfrage"),
    RUECKKEHR("rueckkehr"),
    BEREIT("bereit");

    companion object {
        fun fromWire(value: String?): TruppAction? = entries.firstOrNull { it.wire == value }
    }
}

object AtemschutzWidgetModel {

    /** Ab hier gilt der Stand als alt, „Stand hh:mm" wird orange. */
    const val STALE_MS = 15L * 60L * 1000L

    /** Takt, in dem der vermutete Druck neu gezeichnet wird (±1 min genügt). */
    const val ESTIMATE_REFRESH_MS = 60L * 1000L

    /** Kaputtes JSON → `null`; Zeilen mit unbekanntem Status fallen weg. */
    fun parse(json: String?): AtemschutzWidgetState? {
        if (json.isNullOrBlank()) return null
        return try {
            parse(JSONObject(json))
        } catch (_: JSONException) {
            null
        }
    }

    fun parse(obj: JSONObject): AtemschutzWidgetState? {
        val firecallId = obj.optString("firecallId", "")
        if (firecallId.isBlank()) return null
        val trupps = mutableListOf<AtemschutzWidgetTrupp>()
        val array = obj.optJSONArray("trupps")
        if (array != null) {
            for (i in 0 until array.length()) {
                val row = array.optJSONObject(i) ?: continue
                parseTrupp(row)?.let { trupps += it }
            }
        }
        return AtemschutzWidgetState(
            firecallId = firecallId,
            firecallName = obj.optString("firecallName", ""),
            generatedAt = long(obj, "generatedAt") ?: 0L,
            canWrite = obj.optBoolean("canWrite", false),
            more = (long(obj, "more") ?: 0L).toInt().coerceAtLeast(0),
            trupps = trupps,
        )
    }

    private fun parseTrupp(row: JSONObject): AtemschutzWidgetTrupp? {
        val id = row.optString("id", "")
        val status = TruppStatus.fromWire(string(row, "status")) ?: return null
        if (id.isBlank()) return null
        return AtemschutzWidgetTrupp(
            id = id,
            name = row.optString("name", ""),
            status = status,
            abmarschAt = long(row, "abmarschAt"),
            rueckzugAt = long(row, "rueckzugAt"),
            rueckzugSeit = long(row, "rueckzugSeit"),
            pausiertSeit = long(row, "pausiertSeit"),
            amZielSeit = long(row, "amZielSeit"),
            achtungAt = long(row, "achtungAt"),
            kritischAt = long(row, "kritischAt"),
            dringlichkeit = WidgetColor.fromWire(string(row, "dringlichkeit")),
            druck = long(row, "druck")?.toInt(),
            druckAt = long(row, "druckAt"),
            vermutet = long(row, "vermutet")?.toInt(),
            barProMin = double(row, "barProMin")?.takeIf { it > 0 },
            ziel = string(row, "ziel")?.takeIf { it.isNotBlank() },
            fortschritt = long(row, "fortschritt")?.toInt()?.coerceIn(0, 100),
            atAssp = row.optBoolean("atAssp", false),
        )
    }

    /** Zahl oder `null` — `optLong` allein machte aus „fehlt" eine 0. */
    private fun long(obj: JSONObject, key: String): Long? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val value = obj.optDouble(key, Double.NaN)
        return if (value.isNaN() || value.isInfinite()) null else value.toLong()
    }

    private fun double(obj: JSONObject, key: String): Double? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val value = obj.optDouble(key, Double.NaN)
        return if (value.isNaN() || value.isInfinite()) null else value
    }

    private fun string(obj: JSONObject, key: String): String? =
        if (!obj.has(key) || obj.isNull(key)) null else obj.optString(key)

    /**
     * Farbe zum Zeitpunkt [nowMs]. Die Schwellen kommen fertig gerechnet mit
     * (`achtungAt`, `kritischAt`, `rueckzugAt`), damit das Widget ohne Netz
     * umfärben kann. Nach dem angetretenen Rückzug zählt die mitgelieferte
     * Dringlichkeit (Reservedruck), wie `dringlichkeit()` der TS-Seite.
     */
    fun colorAt(trupp: AtemschutzWidgetTrupp, nowMs: Long): WidgetColor {
        if (trupp.status != TruppStatus.IM_EINSATZ) return WidgetColor.NEUTRAL
        if (trupp.rueckzugSeit != null) return trupp.dringlichkeit ?: WidgetColor.NEUTRAL
        val rueckzugAt = trupp.rueckzugAt ?: return trupp.dringlichkeit ?: WidgetColor.NEUTRAL
        return when {
            nowMs >= rueckzugAt -> WidgetColor.UEBERSCHRITTEN
            trupp.kritischAt != null && nowMs >= trupp.kritischAt -> WidgetColor.KRITISCH
            trupp.achtungAt != null && nowMs >= trupp.achtungAt -> WidgetColor.ACHTUNG
            else -> WidgetColor.OK
        }
    }

    /** Nächster Farbwechsel nach [nowMs] über alle Trupps; keiner → `null`. */
    fun nextColorChange(state: AtemschutzWidgetState, nowMs: Long): Long? =
        state.trupps
            .asSequence()
            .filter { it.status == TruppStatus.IM_EINSATZ && it.rueckzugSeit == null }
            .flatMap { sequenceOf(it.achtungAt, it.kritischAt, it.rueckzugAt) }
            .filterNotNull()
            .filter { it > nowMs }
            .minOrNull()

    /**
     * Vermuteter Druck zum Zeitpunkt [nowMs]: `vermutet` (der Wert der Karte zu
     * [generatedAt], Pausen schon abgezogen) mit dem maßgeblichen Verbrauch
     * fortgeschrieben, wie `vermuteterDruck` in `berechneStand`
     * (src/common/atemschutzUeberwachung.ts). Ohne Verbrauch (Pause) bleibt er
     * stehen. Nur im Einsatz; fehlt `vermutet`, `null`.
     */
    fun estimatedDruck(trupp: AtemschutzWidgetTrupp, generatedAt: Long, nowMs: Long): Int? {
        if (trupp.status != TruppStatus.IM_EINSATZ) return null
        val vermutet = trupp.vermutet ?: return null
        val barProMin = trupp.barProMin ?: return vermutet.coerceAtLeast(0)
        val minutes = (nowMs - generatedAt).coerceAtLeast(0L) / 60_000.0
        return Math.round(vermutet - barProMin * minutes).toInt().coerceAtLeast(0)
    }

    /**
     * What a pressure check starts with: the estimate, rounded down to what a
     * gauge shows. `null` without a usable estimate. Same as
     * `suggestedPressure` in src/common/atemschutzUeberwachung.ts.
     */
    fun suggestedDruck(trupp: AtemschutzWidgetTrupp, generatedAt: Long, nowMs: Long): Int? =
        estimatedDruck(trupp, generatedAt, nowMs)
            ?.let { (it / 10 * 10).coerceAtMost(AtemschutzActionInput.DRUCK_MAX) }
            ?.takeIf { it > 0 }

    /**
     * Wann neu gezeichnet werden muss: Farbwechsel, „Stand" wird orange oder —
     * solange ein Druck fortgeschrieben wird — in einer Minute.
     */
    fun nextRender(state: AtemschutzWidgetState, nowMs: Long): Long? {
        val staleAt = (state.generatedAt + STALE_MS).takeIf { state.generatedAt > 0 && it > nowMs }
        val estimateAt = (nowMs + ESTIMATE_REFRESH_MS).takeIf {
            state.trupps.any { t ->
                t.barProMin != null && (estimatedDruck(t, state.generatedAt, nowMs) ?: 0) > 0
            }
        }
        return listOfNotNull(nextColorChange(state, nowMs), staleAt, estimateAt).minOrNull()
    }

    fun isStale(state: AtemschutzWidgetState, nowMs: Long): Boolean =
        nowMs - state.generatedAt >= STALE_MS

    fun actionsFor(trupp: AtemschutzWidgetTrupp, canWrite: Boolean): List<TruppAction> {
        if (!canWrite) return emptyList()
        return when (trupp.status) {
            TruppStatus.BEREIT, TruppStatus.ZUGETEILT -> listOf(TruppAction.ABMARSCH)
            TruppStatus.IM_EINSATZ -> listOf(TruppAction.DRUCKABFRAGE, TruppAction.RUECKKEHR)
            TruppStatus.ZURUECK -> listOf(TruppAction.BEREIT)
        }
    }

    /**
     * Ob eine FCM-Nachricht den gespeicherten Stand ersetzt. Verworfen wird,
     * was zu einem anderen Einsatz gehört als dem, den die App zuletzt gemeldet
     * hat, und was älter ist als der gespeicherte Stand desselben Einsatzes —
     * FCM hält die Reihenfolge nicht zugesichert ein.
     */
    fun acceptsPush(
        reportedFirecallId: String?,
        current: AtemschutzWidgetState?,
        incoming: AtemschutzWidgetState,
    ): Boolean {
        val expected = reportedFirecallId?.takeIf { it.isNotBlank() } ?: current?.firecallId
        if (expected != null && expected != incoming.firecallId) return false
        if (current != null && current.firecallId == incoming.firecallId &&
            incoming.generatedAt < current.generatedAt
        ) {
            return false
        }
        return true
    }

    /** `revoked` löscht nur den Stand des betroffenen Einsatzes. */
    fun revokes(reportedFirecallId: String?, current: AtemschutzWidgetState?, firecallId: String): Boolean {
        val stored = current?.firecallId ?: reportedFirecallId?.takeIf { it.isNotBlank() }
        return stored == null || firecallId.isBlank() || stored == firecallId
    }
}
