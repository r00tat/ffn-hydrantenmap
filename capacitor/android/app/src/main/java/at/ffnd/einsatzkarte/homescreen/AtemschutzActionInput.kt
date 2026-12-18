package at.ffnd.einsatzkarte.homescreen

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Grobprüfung der Popups am Atemschutz-Widget (AtemschutzActionActivity).
 * Fachlich prüft die Web-App; hier nur, was sich am Gerät sofort sagen lässt.
 * Ohne Android-Abhängigkeiten, damit es als JVM-Test läuft.
 */
object AtemschutzActionInput {

    const val DRUCK_MAX = 400

    /** Eine Zeit bis so weit in der Zukunft gilt für heute, darüber für gestern. */
    const val FUTURE_TOLERANCE_MS = 5L * 60L * 1000L

    private val TIME = Regex("""^\s*(\d{1,2})\s*[:.]?\s*(\d{2})\s*$""")

    sealed interface DruckResult {
        data object Empty : DruckResult
        data class Value(val bar: Int) : DruckResult
        data object Invalid : DruckResult
    }

    /** Leer ist erlaubt; sonst eine ganze Zahl von 0 bis [DRUCK_MAX] bar. */
    fun parseDruck(text: String?): DruckResult {
        val trimmed = text?.trim().orEmpty()
        if (trimmed.isEmpty()) return DruckResult.Empty
        val value = trimmed.toIntOrNull() ?: return DruckResult.Invalid
        return if (value in 0..DRUCK_MAX) DruckResult.Value(value) else DruckResult.Invalid
    }

    /** Vorbelegung des Zeitfelds, `HH:mm`. */
    fun formatTime(ms: Long, zone: TimeZone = TimeZone.getDefault()): String =
        SimpleDateFormat("HH:mm", Locale.ROOT).apply { timeZone = zone }.format(Date(ms))

    /**
     * Zeitpunkt aus dem Zeitfeld. Unverändert gegenüber [prefill] gilt der
     * Moment, in dem das Popup aufging, samt Sekunden. Sonst `hh:mm` von heute;
     * liegt das mehr als [FUTURE_TOLERANCE_MS] nach [nowMs], vom Vortag (über
     * Mitternacht). Unlesbar → `null`.
     */
    fun resolveTime(
        text: String?,
        prefill: String,
        openedAtMs: Long,
        nowMs: Long,
        zone: TimeZone = TimeZone.getDefault(),
    ): Long? {
        val trimmed = text?.trim().orEmpty()
        if (trimmed == prefill) return openedAtMs
        val match = TIME.matchEntire(trimmed) ?: return null
        val hours = match.groupValues[1].toInt()
        val minutes = match.groupValues[2].toInt()
        if (hours > 23 || minutes > 59) return null
        val calendar = Calendar.getInstance(zone).apply {
            timeInMillis = nowMs
            set(Calendar.HOUR_OF_DAY, hours)
            set(Calendar.MINUTE, minutes)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (calendar.timeInMillis - nowMs > FUTURE_TOLERANCE_MS) {
            calendar.add(Calendar.DAY_OF_YEAR, -1)
        }
        return calendar.timeInMillis
    }

    /** ISO 8601 in UTC, wie `Date.toISOString()` der Web-App. */
    fun toIsoUtc(ms: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(Date(ms))

    /** Welche Felder ein Popup zeigt (Tabelle der Spec, B4). */
    data class Fields(
        val zeit: Boolean,
        val druck: Boolean,
        val amZiel: Boolean,
        val rueckzug: Boolean,
        val bemerkung: Boolean,
        val auftrag: Boolean,
        val einsatzziel: Boolean,
    )

    fun fieldsFor(action: TruppAction): Fields = when (action) {
        TruppAction.ABMARSCH -> Fields(
            zeit = true, druck = true, amZiel = false, rueckzug = false,
            bemerkung = false, auftrag = true, einsatzziel = true,
        )
        TruppAction.DRUCKABFRAGE -> Fields(
            zeit = true, druck = true, amZiel = true, rueckzug = true,
            bemerkung = true, auftrag = false, einsatzziel = false,
        )
        TruppAction.RUECKKEHR -> Fields(
            zeit = true, druck = true, amZiel = false, rueckzug = false,
            bemerkung = false, auftrag = false, einsatzziel = false,
        )
        TruppAction.BEREIT -> Fields(
            zeit = false, druck = false, amZiel = false, rueckzug = false,
            bemerkung = false, auftrag = false, einsatzziel = false,
        )
    }

    /**
     * `values` des Auftrags (`WidgetActionValues` in src/common/widgetAction.ts):
     * nur sichtbare, ausgefüllte Felder; Häkchen nur, wenn gesetzt.
     */
    fun values(
        action: TruppAction,
        zeitpunktMs: Long?,
        druck: Int?,
        amZiel: Boolean,
        rueckzug: Boolean,
        bemerkung: String?,
        auftrag: String?,
        einsatzziel: String?,
    ): Map<String, Any> {
        val fields = fieldsFor(action)
        val values = linkedMapOf<String, Any>()
        if (fields.zeit && zeitpunktMs != null) values["zeitpunkt"] = toIsoUtc(zeitpunktMs)
        if (fields.druck && druck != null) values["druck"] = druck
        if (fields.amZiel && amZiel) values["amZiel"] = true
        if (fields.rueckzug && rueckzug) values["rueckzug"] = true
        bemerkung?.trim()?.takeIf { fields.bemerkung && it.isNotEmpty() }?.let { values["bemerkung"] = it }
        auftrag?.trim()?.takeIf { fields.auftrag && it.isNotEmpty() }?.let { values["auftrag"] = it }
        einsatzziel?.trim()?.takeIf { fields.einsatzziel && it.isNotEmpty() }?.let { values["einsatzziel"] = it }
        return values
    }
}
