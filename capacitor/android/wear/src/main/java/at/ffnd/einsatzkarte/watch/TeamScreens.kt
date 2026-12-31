package at.ffnd.einsatzkarte.watch

import android.text.format.DateFormat
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.FilledTonalIconButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SwitchButton
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.VerticalPageIndicator
import androidx.wear.compose.material3.VerticalPagerScaffold
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import at.ffnd.einsatzkarte.homescreen.WidgetColor
import at.ffnd.einsatzkarte.wearlink.WearError
import java.util.Date
import kotlin.math.abs
import kotlinx.coroutines.delay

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
            { Text("${nameOf(team)}: ${timeText(team, now)}", color = colorOf(team, now), maxLines = 2) }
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
    val teams = state.teams
    WatchList(center = 1) {
        item { Text(stringResource(R.string.teams), style = MaterialTheme.typography.titleMedium) }
        problem?.let { item { Hint(stringResource(it), isError = true) } }
        teams?.trupps?.forEach { team ->
            item {
                FilledTonalButton(
                    onClick = { onTeam(team.id) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(nameOf(team), maxLines = 2, overflow = TextOverflow.Ellipsis) },
                    secondaryLabel = { Text(timeText(team, now), color = colorOf(team, now)) },
                )
            }
        }
        teams?.more?.takeIf { it > 0 }?.let { item { Hint(stringResource(R.string.more_teams, it)) } }
        if (state.canCreateTeam) {
            item { IconTextButton(R.drawable.ic_add, R.string.new_team) { actions.createTeam() } }
        }
        if (teams == null) item { Hint(stringResource(R.string.help_no_team_data)) }
        asOf(state, now, actions)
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

/** A waiting team is started here, a deployed one supervised, a returned one finished. */
@Composable
fun TeamScreen(state: WatchUiState, teamId: String, actions: WatchActions, onStep: (TeamStep) -> Unit) {
    val now = currentTime()
    val teams = state.teams
    val team = teams?.trupps?.find { it.id == teamId }
    if (teams == null || team == null) {
        WatchList { item { Hint(stringResource(R.string.no_teams)) } }
        return
    }
    val steps = stepsFor(team, teams.canWrite)
    if (TeamStep.START in steps) {
        StartScreen(team, steps, actions, onStep)
        return
    }
    WatchList(center = if (team.status == TruppStatus.IM_EINSATZ) 2 else 1) {
        item { TeamTitle(team) }
        AtemschutzWidgetModel.estimatedDruck(team, teams.generatedAt, now)?.let {
            item {
                Text(
                    stringResource(R.string.pressure_estimated, it),
                    style = MaterialTheme.typography.displaySmall,
                    textAlign = TextAlign.Center,
                    color = colorOf(team, now),
                )
            }
        }
        val departedAt = team.abmarschAt
        if (team.status == TruppStatus.IM_EINSATZ && departedAt != null) {
            item {
                Text(
                    stringResource(R.string.time_inside, minutesText(now - departedAt)),
                    style = MaterialTheme.typography.titleMedium,
                )
            }
        }
        item { Text(timeText(team, now), style = MaterialTheme.typography.bodyMedium, color = colorOf(team, now)) }
        steps.forEach { step ->
            item {
                IconTextButton(iconOf(step), textOf(step), isPrimary = step == steps.first()) {
                    if (step == TeamStep.READY) actions.runTeamStep(teamId, step, System.currentTimeMillis(), null) else onStep(step)
                }
            }
        }
        val pressure = team.druck
        val measuredAt = team.druckAt
        if (pressure != null && measuredAt != null) {
            item { Hint(stringResource(R.string.pressure_measured, pressure, clock(measuredAt))) }
        }
        team.ziel?.let { item { Hint(it) } }
        asOf(state, now, actions)
    }
}

@Composable
private fun StartScreen(
    team: AtemschutzWidgetTrupp,
    steps: List<TeamStep>,
    actions: WatchActions,
    onStep: (TeamStep) -> Unit,
) {
    var pressure by rememberSaveable { mutableIntStateOf(team.druck ?: START_PRESSURE) }
    val change = { up: Boolean -> pressure = stepPressure(pressure, pressure, up) }
    val others: List<@Composable () -> Unit> = (steps - TeamStep.START).map { step ->
        { IconTextButton(iconOf(step), textOf(step), isPrimary = false) { onStep(step) } }
    }
    PressureScreen(
        change,
        title = { TeamTitle(team) },
        dial = { PressureInput(pressure, note = null, change) },
        button = R.string.start_short,
        onConfirm = { actions.runTeamStep(team.id, TeamStep.START, System.currentTimeMillis(), pressure) },
        others = others,
    )
}

/** Confirms one step, with the pressure if it was reported along. */
@Composable
fun TeamStepScreen(state: WatchUiState, teamId: String, step: TeamStep?, actions: WatchActions) {
    val teams = state.teams
    val team = teams?.trupps?.find { it.id == teamId }
    // When the screen was opened: that is when the radio message came in.
    val openedAt = rememberSaveable { System.currentTimeMillis() }
    // Starts with the estimate, saving confirms it. Where the pressure is
    // optional, a second button saves the report without it.
    var pressure by rememberSaveable {
        mutableStateOf(
            if (step?.takesPressure == true && teams != null && team != null) {
                AtemschutzWidgetModel.suggestedDruck(team, teams.generatedAt, openedAt)
            } else null,
        )
    }
    var isEstimate by rememberSaveable { mutableStateOf(pressure != null) }
    if (teams == null || team == null || step == null) {
        WatchList { item { Hint(stringResource(R.string.no_teams)) } }
        return
    }
    val change = { up: Boolean ->
        if (step.takesPressure) {
            pressure = stepPressure(pressure, suggestedPressure(team, teams.generatedAt, openedAt), up)
            isEstimate = false
        }
    }
    val note = when {
        isEstimate -> R.string.estimated
        pressure == null && step != TeamStep.REPORT -> R.string.optional
        else -> null
    }
    val withoutPressure: @Composable () -> Unit = {
        FilledTonalButton(
            onClick = { actions.runTeamStep(teamId, step, openedAt, null) },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(stringResource(R.string.save_without_pressure)) },
        )
    }
    PressureScreen(
        change,
        title = {
            Text(
                stringResource(textOf(step)),
                style = MaterialTheme.typography.titleMedium,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                nameOf(team),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        },
        dial = if (step.takesPressure) ({ PressureInput(pressure, note, change) }) else null,
        button = if (step.takesPressure) R.string.save else R.string.confirm,
        enabled = step != TeamStep.REPORT || pressure != null,
        onConfirm = { actions.runTeamStep(teamId, step, openedAt, pressure) },
        others = if (step.takesPressure && step != TeamStep.REPORT && pressure != null) listOf(withoutPressure) else emptyList(),
    )
}

/**
 * Title, pressure and main button on one page without scrolling, so the crown
 * is free for the pressure; the other buttons are one swipe away on a page of
 * their own. Google Play rejects anything the round edge cuts off at rest, see
 * docs/wear-os.md and RoundDisplayTest.
 */
@Composable
private fun PressureScreen(
    onStep: (up: Boolean) -> Unit,
    title: @Composable ColumnScope.() -> Unit,
    dial: (@Composable () -> Unit)?,
    button: Int,
    onConfirm: () -> Unit,
    others: List<@Composable () -> Unit>,
    enabled: Boolean = true,
) {
    val pageCount by rememberUpdatedState(if (others.isEmpty()) 1 else 2)
    val pages = rememberPagerState { pageCount }
    val focus = remember { FocusRequester() }
    val haptics = LocalHapticFeedback.current
    var rest by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(Unit) { focus.requestFocus() }
    VerticalPagerScaffold(
        pages,
        pageIndicator = if (others.isEmpty()) null else ({ VerticalPageIndicator(pages) }),
    ) {
        VerticalPager(
            pages,
            // The crown sets the pressure instead of turning pages.
            rotaryScrollableBehavior = null,
            modifier = Modifier
                .fillMaxSize()
                .onRotaryScrollEvent { event ->
                    if (pages.currentPage != 0) return@onRotaryScrollEvent true
                    val turn = turnCrown(rest, event.verticalScrollPixels)
                    rest = turn.rest
                    repeat(abs(turn.steps)) { onStep(turn.steps > 0) }
                    if (turn.steps != 0) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    true
                }
                .focusRequester(focus)
                .focusable(),
        ) { page ->
            AnimatedPage(page, pages) {
                FittingText {
                    ScreenScaffold { padding ->
                        if (page == 0) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxSize()) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.SpaceEvenly,
                                    modifier = Modifier.weight(1f).padding(padding.withoutBottom()),
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        // The display is narrower up here.
                                        modifier = Modifier.fillMaxWidth(TITLE_WIDTH),
                                        content = title,
                                    )
                                    dial?.invoke()
                                }
                                EdgeButton(onConfirm, enabled = enabled, buttonSize = EdgeButtonSize.Small) {
                                    Text(stringResource(button), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        } else {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
                                modifier = Modifier.fillMaxSize().padding(padding),
                            ) { others.forEach { it() } }
                        }
                    }
                }
            }
        }
    }
}

private const val TITLE_WIDTH = 0.72f

/** Smallest display in dp; the page is full there with text of the default size. */
private const val SMALLEST_DISPLAY = 192f

/** Larger text only as far as the display has room for it: these pages do not scroll. */
@Composable
private fun FittingText(content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val limit = (LocalConfiguration.current.screenWidthDp / SMALLEST_DISPLAY).coerceAtLeast(1f)
    CompositionLocalProvider(LocalDensity provides Density(density.density, minOf(density.fontScale, limit)), content)
}

@Composable
private fun PaddingValues.withoutBottom(): PaddingValues {
    val direction = LocalLayoutDirection.current
    return PaddingValues(calculateStartPadding(direction), calculateTopPadding(), calculateEndPadding(direction), 0.dp)
}

@Composable
private fun IconTextButton(icon: Int, text: Int, isPrimary: Boolean = true, onClick: () -> Unit) {
    val label: @Composable RowScope.() -> Unit = { Text(stringResource(text)) }
    val image: @Composable BoxScope.() -> Unit = { Icon(painterResource(icon), contentDescription = null) }
    if (isPrimary) Button(onClick, Modifier.fillMaxWidth(), icon = image, label = label)
    else FilledTonalButton(onClick, Modifier.fillMaxWidth(), icon = image, label = label)
}

@Composable
private fun PressureInput(pressure: Int?, note: Int?, onStep: (up: Boolean) -> Unit) = Row(
    horizontalArrangement = Arrangement.SpaceEvenly,
    verticalAlignment = Alignment.CenterVertically,
    modifier = Modifier.fillMaxWidth(),
) {
    FilledTonalIconButton(onClick = { onStep(false) }) { Text("−") }
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.weight(1f)) {
        Text(stringResource(R.string.pressure, pressure?.toString() ?: "–"), style = MaterialTheme.typography.titleLarge, maxLines = 1)
        note?.let {
            Text(
                stringResource(it),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    FilledTonalIconButton(onClick = { onStep(true) }) { Text("+") }
}

/** The phone gives the number to a new team; until it reports it, there is none. */
@Composable
private fun nameOf(team: AtemschutzWidgetTrupp): String = team.name.ifEmpty { stringResource(R.string.new_team) }

@Composable
private fun TeamTitle(team: AtemschutzWidgetTrupp) = Column(
    horizontalAlignment = Alignment.CenterHorizontally,
    modifier = Modifier.fillMaxWidth(),
) {
    Text(
        nameOf(team),
        style = MaterialTheme.typography.titleMedium,
        textAlign = TextAlign.Center,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
}

/** Time of the state, with a button to ask for a new one. */
private fun ScalingLazyListScope.asOf(state: WatchUiState, now: Long, actions: WatchActions) {
    state.teams?.let { teams ->
        item {
            Hint(
                stringResource(R.string.as_of, clock(teams.generatedAt)),
                isError = AtemschutzWidgetModel.isStale(teams, now),
            )
        }
    }
    state.refreshProblem?.let { problem ->
        item { Hint(problem.message ?: stringResource(errorText(problem.error ?: WearError.FAILED)), isError = true) }
    }
    if (state.phone?.firecall != null) {
        item {
            WideButton(
                stringResource(if (state.refreshingTeams) R.string.refreshing else R.string.refresh),
                enabled = !state.refreshingTeams,
            ) { actions.refreshTeams() }
        }
    }
}

@Composable
private fun timeText(team: AtemschutzWidgetTrupp, now: Long): String {
    val retreatAt = team.rueckzugAt
    val retreatingSince = team.rueckzugSeit
    return when {
        team.status != TruppStatus.IM_EINSATZ -> stringResource(statusText(team.status))
        retreatingSince != null -> "${stringResource(R.string.team_retreating)} ${minutesText(now - retreatingSince)}"
        team.pausiertSeit != null -> stringResource(R.string.paused_for, minutesText(now - team.pausiertSeit))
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

fun statusText(status: TruppStatus) = when (status) {
    TruppStatus.BEREIT, TruppStatus.ZUGETEILT -> R.string.team_ready
    TruppStatus.IM_EINSATZ -> R.string.team_inside
    TruppStatus.ZURUECK -> R.string.team_returned
}

private fun textOf(step: TeamStep) = when (step) {
    TeamStep.START -> R.string.action_start
    TeamStep.REPORT -> R.string.action_report
    TeamStep.AT_TARGET -> R.string.action_at_target
    TeamStep.RETREAT -> R.string.action_retreat
    TeamStep.PAUSE -> R.string.action_pause
    TeamStep.RESUME -> R.string.resume
    TeamStep.RETURN -> R.string.action_return
    TeamStep.READY -> R.string.action_ready
    TeamStep.HANDOVER -> R.string.action_handover
    TeamStep.END -> R.string.action_dismiss
}

private fun iconOf(step: TeamStep) = when (step) {
    TeamStep.START, TeamStep.RESUME, TeamStep.READY -> R.drawable.ic_play
    TeamStep.REPORT -> R.drawable.ic_air
    TeamStep.AT_TARGET -> R.drawable.ic_flag
    TeamStep.RETREAT, TeamStep.HANDOVER -> R.drawable.ic_retreat
    TeamStep.PAUSE -> R.drawable.ic_pause
    TeamStep.RETURN, TeamStep.END -> R.drawable.ic_stop
}
