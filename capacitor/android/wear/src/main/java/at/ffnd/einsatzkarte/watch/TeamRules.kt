package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.homescreen.AtemschutzActionInput
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppAction
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import at.ffnd.einsatzkarte.homescreen.WidgetColor
import java.util.Locale
import kotlin.math.abs
import org.json.JSONObject

/** The deployed team that has to retreat first; one that already does needs no attention. */
fun mostUrgent(teams: AtemschutzWidgetState?): AtemschutzWidgetTrupp? = teams?.trupps
    ?.filter { it.status == TruppStatus.IM_EINSATZ && it.rueckzugSeit == null && it.rueckzugAt != null }
    ?.minByOrNull { it.rueckzugAt!! }

/** "4:05" for minutes and seconds, regardless of the sign. */
fun minutesText(durationMs: Long): String {
    val seconds = abs(durationMs) / 1000
    return String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)
}

/**
 * Where the pressure dial starts: near the estimate, so that few taps are
 * needed. It is only a start, never a reading (docs/wear-os.md).
 */
fun suggestedPressure(team: AtemschutzWidgetTrupp, generatedAt: Long, nowMs: Long): Int {
    val estimate = AtemschutzWidgetModel.estimatedDruck(team, generatedAt, nowMs) ?: team.druck ?: 300
    return (estimate / PRESSURE_STEP * PRESSURE_STEP).coerceIn(0, AtemschutzActionInput.DRUCK_MAX)
}

const val PRESSURE_STEP = 10

/** [current] is `null` as long as nobody has entered anything. */
fun stepPressure(current: Int?, suggested: Int, up: Boolean): Int =
    if (current == null) suggested
    else (current + if (up) PRESSURE_STEP else -PRESSURE_STEP).coerceIn(0, AtemschutzActionInput.DRUCK_MAX)

/** Request as the breathing apparatus widget sends it (`src/common/widgetAction.ts`). */
fun teamRequest(
    id: String,
    firecallId: String,
    teamId: String,
    action: TruppAction,
    timeMs: Long,
    pressure: Int? = null,
    atTarget: Boolean = false,
    retreat: Boolean = false,
): ByteArray = JSONObject()
    .put("id", id)
    .put("type", "atemschutz")
    .put("firecallId", firecallId)
    .put("action", action.wire)
    .put("targetId", teamId)
    .put(
        "values",
        JSONObject(AtemschutzActionInput.values(action, timeMs, pressure, atTarget, retreat, null, null, null)),
    )
    .toString().toByteArray()

data class TeamWarning(val team: AtemschutzWidgetTrupp, val color: WidgetColor)

/** @param colors last color per team, to be passed to the next check */
data class WarningCheck(val warnings: List<TeamWarning>, val colors: Map<String, WidgetColor>)

/**
 * Warns when a team gets into a worse color than at the last check. Comparing
 * colors instead of times also covers a late alarm and a new pressure that
 * moves the retreat into the past.
 */
fun checkWarnings(teams: AtemschutzWidgetState?, before: Map<String, WidgetColor>, nowMs: Long): WarningCheck {
    val colors = teams?.trupps.orEmpty()
        // A retreat under way ends the warnings, as on the phone.
        .filter { it.status == TruppStatus.IM_EINSATZ && it.rueckzugSeit == null }
        .associateWith { AtemschutzWidgetModel.colorAt(it, nowMs) }
        .filterValues { it in WARNING_ORDER }
    return WarningCheck(
        warnings = colors.filter { (team, color) ->
            WARNING_ORDER.indexOf(color) > WARNING_ORDER.indexOf(before[team.id])
        }.map { TeamWarning(it.key, it.value) },
        colors = colors.mapKeys { it.key.id },
    )
}

private val WARNING_ORDER = listOf(WidgetColor.ACHTUNG, WidgetColor.KRITISCH, WidgetColor.UEBERSCHRITTEN)
