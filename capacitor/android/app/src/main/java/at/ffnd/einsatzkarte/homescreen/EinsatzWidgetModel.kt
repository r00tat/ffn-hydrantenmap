package at.ffnd.einsatzkarte.homescreen

import java.text.ParsePosition
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Was das Einsatz-Widget vom jüngsten Einsatz kennt. Kommt auf zwei Wegen:
 * von der offenen App (`HomeScreenPlugin.updateEinsatz`, Zeiten schon als
 * Millisekunden) oder aus Firestore (`EinsatzWidgetRefresher`, Zeiten als
 * Text, gelesen über [FirecallTimeParser]).
 */
data class EinsatzWidgetData(
    val id: String,
    val name: String,
    /** `einsatz`, `uebung` oder `sonstiges` (Firecall.art); fehlt → einsatz. */
    val art: String,
    val description: String,
    val dateMs: Long?,
    val abrueckenMs: Long?,
    /** Wann das Widget diesen Stand bekommen hat. */
    val updatedAtMs: Long,
)

enum class EinsatzPhase { RUNNING, ENDED }

object EinsatzWidgetModel {

    /**
     * Ab wann ein Einsatz ohne Abrücken nicht mehr als laufend gilt. Viele
     * Einsätze bekommen nie ein Abrücken eingetragen; ohne Grenze stünde der
     * letzte davon wochenlang als „laufend" am Startbildschirm.
     */
    const val RUNNING_LIMIT_MS = 24L * 60L * 60L * 1000L

    fun phase(data: EinsatzWidgetData, nowMs: Long): EinsatzPhase {
        if (data.abrueckenMs != null) return EinsatzPhase.ENDED
        val date = data.dateMs ?: return EinsatzPhase.ENDED
        return if (nowMs - date < RUNNING_LIMIT_MS) EinsatzPhase.RUNNING else EinsatzPhase.ENDED
    }

    /** „45 min", „2 h 05 min" — für die Dauer eines beendeten Einsatzes. */
    fun formatDuration(durationMs: Long): String {
        val totalMinutes = (durationMs.coerceAtLeast(0L) / 60_000L)
        val hours = totalMinutes / 60
        val minutes = totalMinutes % 60
        return if (hours == 0L) "$minutes min"
        else String.format(Locale.GERMAN, "%d h %02d min", hours, minutes)
    }

    /** „14:32" am selben Tag, sonst „17.12. 14:32". */
    fun formatAlarmTime(dateMs: Long, nowMs: Long, timeZone: TimeZone): String {
        val date = Calendar.getInstance(timeZone).apply { timeInMillis = dateMs }
        val now = Calendar.getInstance(timeZone).apply { timeInMillis = nowMs }
        val sameDay = date.get(Calendar.YEAR) == now.get(Calendar.YEAR) &&
            date.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)
        val pattern = if (sameDay) "HH:mm" else "dd.MM. HH:mm"
        return SimpleDateFormat(pattern, Locale.GERMAN).apply { this.timeZone = timeZone }
            .format(date.time)
    }
}

/**
 * Liest die Zeitangaben eines Einsatz-Dokuments. Wie `parseTimestamp` auf der
 * TS-Seite (src/common/time-format.ts): ISO 8601 aus dem Einsatz-Dialog und
 * dem BlaulichtSMS-Import, dazu die deutschen Schreibweisen älterer Einsätze.
 * Bewusst `SimpleDateFormat` statt `java.time`: minSdk 24 kennt `java.time`
 * nicht ohne Desugaring.
 */
object FirecallTimeParser {

    private val UTC = TimeZone.getTimeZone("UTC")

    /** Muster mit Zone (`Z`/`+01:00`) — eindeutig. */
    private val ZONED = listOf(
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mmXXX",
    )

    /** Muster ohne Zone — gelten in der Zeitzone des Geräts. */
    private val LOCAL = listOf(
        "yyyy-MM-dd'T'HH:mm:ss.SSS",
        "yyyy-MM-dd'T'HH:mm:ss",
        "yyyy-MM-dd'T'HH:mm",
        "dd.MM.yyyy HH:mm:ss",
        "dd.MM.yyyy, HH:mm:ss",
        "dd.MM.yyyy'T'HH:mm:ss",
        "dd.MM.yyyy HH:mm",
    )

    fun parse(value: String?, localZone: TimeZone = TimeZone.getDefault()): Long? {
        val text = value?.trim().orEmpty()
        if (text.isEmpty()) return null
        for (pattern in ZONED) parseExact(text, pattern, UTC)?.let { return it }
        for (pattern in LOCAL) parseExact(text, pattern, localZone)?.let { return it }
        return null
    }

    private fun parseExact(text: String, pattern: String, zone: TimeZone): Long? {
        val format = SimpleDateFormat(pattern, Locale.ROOT).apply {
            timeZone = zone
            isLenient = false
        }
        val position = ParsePosition(0)
        val date = format.parse(text, position) ?: return null
        return if (position.index == text.length) date.time else null
    }
}
