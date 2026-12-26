package at.ffnd.einsatzkarte.watch

import android.text.format.DateFormat
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.FilledTonalIconButton
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.SwitchButton
import androidx.wear.compose.material3.Text
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppAction
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import at.ffnd.einsatzkarte.homescreen.WidgetColor
import java.util.Date
import kotlinx.coroutines.delay

data class TeamActionInput(
    val teamId: String,
    val action: TruppAction,
    /** When the screen was opened: that is when the radio message came in. */
    val timeMs: Long,
    val pressure: Int?,
    val atTarget: Boolean,
    val retreat: Boolean,
)

@Composable
private fun currentTime(): Long {
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(1_000)
            value = System.currentTimeMillis()
        }
    }
    return now
}

@Composable
private fun clock(ms: Long): String = DateFormat.getTimeFormat(LocalContext.current).format(Date(ms))

/** Entry on the first screen, with the team that has to retreat first. */
@Composable
fun TeamsButton(teams: AtemschutzWidgetState?, onClick: () -> Unit) {
    val now = currentTime()
    val urgent = mostUrgent(teams)
    FilledTonalButton(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(stringResource(R.string.teams)) },
        secondaryLabel = urgent?.let { team ->
            { Text("${team.name}: ${timeText(team, now)}", color = colorOf(team, now), maxLines = 2) }
        },
    )
}

@Composable
fun TeamsScreen(
    state: WatchUiState,
    warnings: Boolean,
    problem: Int?,
    actions: WatchActions,
    onTeam: (String) -> Unit,
) {
    val now = currentTime()
    val teams = state.phone?.teams
    WatchList {
        item { Text(stringResource(R.string.teams), style = MaterialTheme.typography.titleMedium) }
        if (teams != null) item { AsOf(teams, now) }
        problem?.let { item { Hint(stringResource(it), isError = true) } }
        if (teams == null) item { Hint(stringResource(R.string.help_no_team_data)) }
        else if (teams.trupps.isEmpty()) item { Hint(stringResource(R.string.help_create_team)) }
        teams?.trupps?.forEach { team ->
            item {
                FilledTonalButton(
                    onClick = { onTeam(team.id) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(team.name, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                    secondaryLabel = { Text(timeText(team, now), color = colorOf(team, now)) },
                )
            }
        }
        teams?.more?.takeIf { it > 0 }?.let { item { Hint(stringResource(R.string.more_teams, it)) } }
        item {
            SwitchButton(
                checked = warnings,
                onCheckedChange = actions::setWarnings,
                modifier = Modifier.fillMaxWidth(),
                label = { Text(stringResource(R.string.warnings)) },
            )
        }
    }
}

@Composable
fun TeamScreen(state: WatchUiState, teamId: String, onAction: (TruppAction) -> Unit) {
    val now = currentTime()
    val teams = state.phone?.teams
    val team = teams?.trupps?.find { it.id == teamId }
    WatchList {
        if (teams == null || team == null) {
            item { Hint(stringResource(R.string.no_teams)) }
            return@WatchList
        }
        item { TeamTitle(team) }
        item {
            Text(timeText(team, now), style = MaterialTheme.typography.titleLarge, color = colorOf(team, now))
        }
        AtemschutzWidgetModel.estimatedDruck(team, teams.generatedAt, now)?.let {
            item { Hint(stringResource(R.string.pressure_estimated, it)) }
        }
        val pressure = team.druck
        val measuredAt = team.druckAt
        if (pressure != null && measuredAt != null) {
            item { Hint(stringResource(R.string.pressure_measured, pressure, clock(measuredAt))) }
        }
        team.ziel?.let { item { Hint(it) } }
        item { AsOf(teams, now) }
        AtemschutzWidgetModel.actionsFor(team, teams.canWrite).forEach { action ->
            item { WideButton(stringResource(actionText(action))) { onAction(action) } }
        }
    }
}

@Composable
fun TeamActionScreen(state: WatchUiState, teamId: String, action: TruppAction?, actions: WatchActions) {
    val teams = state.phone?.teams
    val team = teams?.trupps?.find { it.id == teamId }
    val openedAt = rememberSaveable { System.currentTimeMillis() }
    // Empty until somebody enters it: an estimate must never be saved as a reading.
    var pressure by rememberSaveable { mutableStateOf<Int?>(null) }
    var atTarget by rememberSaveable { mutableStateOf(false) }
    var retreat by rememberSaveable { mutableStateOf(false) }
    val isReport = action == TruppAction.DRUCKABFRAGE
    WatchList {
        if (teams == null || team == null || action == null) {
            item { Hint(stringResource(R.string.no_teams)) }
            return@WatchList
        }
        item { TeamTitle(team) }
        item { Hint(stringResource(actionText(action))) }
        if (action != TruppAction.BEREIT) {
            item {
                PressureInput(pressure) { up ->
                    pressure = stepPressure(pressure, suggestedPressure(team, teams.generatedAt, openedAt), up)
                }
            }
        }
        if (isReport) {
            item {
                SwitchButton(
                    checked = atTarget,
                    onCheckedChange = { atTarget = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.at_target)) },
                )
            }
            item {
                SwitchButton(
                    checked = retreat,
                    onCheckedChange = { retreat = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.retreat)) },
                )
            }
        }
        item {
            Button(
                onClick = { actions.runTeamAction(TeamActionInput(teamId, action, openedAt, pressure, atTarget, retreat)) },
                enabled = !isReport || pressure != null || atTarget || retreat,
                modifier = Modifier.fillMaxWidth(),
                label = { Text(stringResource(R.string.save)) },
            )
        }
    }
}

@Composable
private fun PressureInput(pressure: Int?, onStep: (up: Boolean) -> Unit) = Row(
    horizontalArrangement = Arrangement.SpaceEvenly,
    verticalAlignment = Alignment.CenterVertically,
    modifier = Modifier.fillMaxWidth(),
) {
    FilledTonalIconButton(onClick = { onStep(false) }) { Text("−") }
    Text(stringResource(R.string.pressure, pressure?.toString() ?: "–"), style = MaterialTheme.typography.titleLarge)
    FilledTonalIconButton(onClick = { onStep(true) }) { Text("+") }
}

@Composable
private fun TeamTitle(team: AtemschutzWidgetTrupp) = Column(
    horizontalAlignment = Alignment.CenterHorizontally,
    modifier = Modifier.fillMaxWidth(),
) {
    Text(
        team.name,
        style = MaterialTheme.typography.titleMedium,
        textAlign = TextAlign.Center,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun AsOf(teams: AtemschutzWidgetState, now: Long) = Hint(
    stringResource(R.string.as_of, clock(teams.generatedAt)),
    isError = AtemschutzWidgetModel.isStale(teams, now),
)

@Composable
private fun timeText(team: AtemschutzWidgetTrupp, now: Long): String {
    val retreatAt = team.rueckzugAt
    val retreatingSince = team.rueckzugSeit
    return when {
        team.status != TruppStatus.IM_EINSATZ -> stringResource(statusText(team.status))
        retreatingSince != null -> "${stringResource(R.string.team_retreating)} ${minutesText(now - retreatingSince)}"
        // No end while the team is paused.
        retreatAt == null -> stringResource(R.string.team_inside)
        else -> stringResource(if (now < retreatAt) R.string.time_left else R.string.overdue, minutesText(retreatAt - now))
    }
}

@Composable
private fun colorOf(team: AtemschutzWidgetTrupp, now: Long): Color = when (AtemschutzWidgetModel.colorAt(team, now)) {
    WidgetColor.OK -> Color(0xFF81C784)
    WidgetColor.ACHTUNG -> Color(0xFFFFD54F)
    WidgetColor.KRITISCH, WidgetColor.UEBERSCHRITTEN -> Color(0xFFFF8A80)
    WidgetColor.NEUTRAL -> MaterialTheme.colorScheme.onSurfaceVariant
}

private fun statusText(status: TruppStatus) = when (status) {
    TruppStatus.BEREIT -> R.string.team_ready
    TruppStatus.ZUGETEILT -> R.string.team_assigned
    TruppStatus.IM_EINSATZ -> R.string.team_inside
    TruppStatus.ZURUECK -> R.string.team_returned
}

private fun actionText(action: TruppAction) = when (action) {
    TruppAction.ABMARSCH -> R.string.action_depart
    TruppAction.DRUCKABFRAGE -> R.string.action_report
    TruppAction.RUECKKEHR -> R.string.action_return
    TruppAction.BEREIT -> R.string.action_ready
}
