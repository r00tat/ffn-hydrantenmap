package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.homescreen.AtemschutzActionInput
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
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
    val estimate = AtemschutzWidgetModel.estimatedDruck(team, generatedAt, nowMs) ?: team.druck ?: START_PRESSURE
    return (estimate / PRESSURE_STEP * PRESSURE_STEP).coerceIn(0, AtemschutzActionInput.DRUCK_MAX)
}

const val PRESSURE_STEP = 10

/** Shown before the start and saved with it, as a full cylinder is the rule. */
const val START_PRESSURE = 300

/** [current] is `null` as long as nobody has entered anything. */
fun stepPressure(current: Int?, suggested: Int, up: Boolean): Int =
    if (current == null) suggested
    else (current + if (up) PRESSURE_STEP else -PRESSURE_STEP).coerceIn(0, AtemschutzActionInput.DRUCK_MAX)

/** The turns of the crown so far that did not make a whole step yet, and the steps. */
data class CrownTurn(val steps: Int, val rest: Float)

/** Pixels of the crown per pressure step. */
private const val CROWN_STEP_PX = 48f

fun turnCrown(rest: Float, pixels: Float): CrownTurn {
    val total = rest + pixels
    val steps = (total / CROWN_STEP_PX).toInt()
    return CrownTurn(steps, total - steps * CROWN_STEP_PX)
}

/**
 * What the watch offers for a team, one button each. [wire] is the action in
 * `src/common/widgetAction.ts`.
 */
enum class TeamStep(val wire: String, val takesPressure: Boolean = true) {
    START("abmarsch"),
    REPORT("druckabfrage"),
    AT_TARGET("druckabfrage"),
    RETREAT("druckabfrage"),
    PAUSE("druckabfrage"),
    RESUME("druckabfrage"),
    RETURN("rueckkehr"),
    READY("bereit", takesPressure = false),
    /** Stays available at the staging area, [END] does not. */
    HANDOVER("assp", takesPressure = false),
    END("beenden", takesPressure = false);

    companion object {
        fun of(name: String?): TeamStep? = entries.find { it.name == name }
    }
}

fun stepsFor(team: AtemschutzWidgetTrupp, canWrite: Boolean): List<TeamStep> = when {
    !canWrite -> emptyList()
    team.status == TruppStatus.BEREIT || team.status == TruppStatus.ZUGETEILT ->
        listOfNotNull(TeamStep.START, TeamStep.HANDOVER.takeIf { !team.atAssp }, TeamStep.END)
    team.status == TruppStatus.ZURUECK -> listOf(TeamStep.READY, TeamStep.HANDOVER, TeamStep.END)
    // The state says nothing about a pause during the retreat.
    team.rueckzugSeit != null -> listOf(TeamStep.REPORT, TeamStep.RETURN)
    else -> listOfNotNull(
        // What ends the pause comes first.
        TeamStep.RESUME.takeIf { team.pausiertSeit != null },
        TeamStep.REPORT,
        TeamStep.AT_TARGET.takeIf { team.amZielSeit == null },
        TeamStep.RETREAT,
        TeamStep.PAUSE.takeIf { team.pausiertSeit == null },
        TeamStep.RETURN,
    )
}

/** Request as the breathing apparatus widget sends it (`src/common/widgetAction.ts`). */
fun teamRequest(
    id: String,
    firecallId: String,
    teamId: String,
    step: TeamStep,
    timeMs: Long,
    pressure: Int? = null,
): ByteArray {
    val values = JSONObject()
    if (step.takesPressure) values.put("zeitpunkt", AtemschutzActionInput.toIsoUtc(timeMs)).putOpt("druck", pressure)
    when (step) {
        TeamStep.AT_TARGET -> values.put("amZiel", true)
        TeamStep.RETREAT -> values.put("rueckzug", true)
        TeamStep.PAUSE -> values.put("pause", "start")
        TeamStep.RESUME -> values.put("pause", "ende")
        else -> Unit
    }
    return request(id, firecallId, step.wire, teamId, values)
}

/** A team without names. [id] becomes the id of the team. */
fun newTeamRequest(id: String, firecallId: String): ByteArray =
    request(id, firecallId, "anlegen", "", JSONObject().put("quick", true))

private fun request(id: String, firecallId: String, action: String, targetId: String, values: JSONObject) = JSONObject()
    .put("id", id)
    .put("type", "atemschutz")
    .put("firecallId", firecallId)
    .put("action", action)
    .put("targetId", targetId)
    .put("values", values)
    .toString().toByteArray()

/**
 * A saved action the phone does not show yet, which can take some seconds.
 * Without it the same button would still be there and be pressed again.
 *
 * @param before what the phone reported when the action was sent
 * @param after `null` if the team disappears
 */
data class TeamChange(
    val firecallId: String,
    val teamId: String,
    val before: AtemschutzWidgetTrupp?,
    val after: AtemschutzWidgetTrupp?,
) {
    /** As soon as the phone reports anything else, that is newer. */
    fun isPending(teams: AtemschutzWidgetState?): Boolean =
        (teams == null || teams.firecallId == firecallId) &&
            teams?.trupps?.find { it.id == teamId }?.facts() == before?.facts()
}

/** Without what is recalculated each time although nothing has happened. */
private fun AtemschutzWidgetTrupp.facts() =
    copy(vermutet = null, barProMin = null, fortschritt = null, dringlichkeit = null)

fun withChanges(teams: AtemschutzWidgetState?, firecallId: String?, changes: List<TeamChange>): AtemschutzWidgetState? {
    val pending = changes.filter { it.firecallId == firecallId && it.isPending(teams) }
    if (pending.isEmpty() || firecallId == null) return teams
    val state = teams ?: AtemschutzWidgetState(firecallId, "", System.currentTimeMillis(), canWrite = true, more = 0, trupps = emptyList())
    val changed = pending.associateBy { it.teamId }
    val known = state.trupps.map { it.id }.toSet()
    return state.copy(
        trupps = state.trupps.mapNotNull { if (it.id in changed) changed.getValue(it.id).after else it } +
            pending.filter { it.teamId !in known }.mapNotNull { it.after },
    )
}

/** What [step] makes of the team until the phone reports it. The times to retreat only come from there. */
fun afterStep(team: AtemschutzWidgetTrupp, step: TeamStep, timeMs: Long, pressure: Int?): AtemschutzWidgetTrupp? {
    val read = if (pressure == null) team else team.copy(druck = pressure, druckAt = timeMs, vermutet = pressure, barProMin = null)
    return when (step) {
        TeamStep.START -> read.copy(status = TruppStatus.IM_EINSATZ, abmarschAt = timeMs)
        TeamStep.REPORT -> read
        TeamStep.AT_TARGET -> read.copy(amZielSeit = timeMs)
        TeamStep.RETREAT -> read.copy(rueckzugSeit = timeMs, pausiertSeit = null)
        TeamStep.PAUSE -> read.copy(pausiertSeit = timeMs, barProMin = null, rueckzugAt = null, achtungAt = null, kritischAt = null)
        TeamStep.RESUME -> read.copy(pausiertSeit = null)
        TeamStep.RETURN -> read.copy(status = TruppStatus.ZURUECK)
        TeamStep.HANDOVER ->
            if (team.status == TruppStatus.ZURUECK) null else read.copy(status = TruppStatus.BEREIT, atAssp = true)
        TeamStep.READY, TeamStep.END -> null
    }
}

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
