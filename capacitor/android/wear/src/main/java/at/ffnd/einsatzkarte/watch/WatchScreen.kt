package at.ffnd.einsatzkarte.watch

import android.net.Uri
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyColumnDefaults
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import at.ffnd.einsatzkarte.wearlink.GasValues
import at.ffnd.einsatzkarte.wearlink.RadiacodeValues
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearReply
import java.text.NumberFormat

/** Everything the screens can trigger. */
interface WatchActions {
    fun retryConnection()
    fun openStoreOnPhone()
    fun start(mode: RecordingMode)
    fun execute(command: WearCommand)
    fun pauseTrack(paused: Boolean)
    fun stopTrack()
    fun mayLocate(): Boolean
    fun dictateMarker()
    fun addUnnamedMarker()
    fun dictateDiaryEntry()
    fun askAssistant()
    fun createTeam()
    fun refreshTeams()
    fun runTeamStep(teamId: String, step: TeamStep, timeMs: Long, pressure: Int?)
    fun setWarnings(enabled: Boolean)
}

private object Routes {
    const val HOME = "home"
    const val OUTCOME = "outcome"
    const val MARKER = "marker"
    const val TEAMS = "teams"
    const val TEAM = "team/{id}"
    const val TEAM_STEP = "team/{id}/{step}"

    fun team(id: String) = "team/${Uri.encode(id)}"
}

@Composable
fun WatchScreens(
    state: WatchUiState,
    track: WatchTrack?,
    warnings: Boolean,
    problem: Int?,
    target: StartTarget?,
    onTargetOpened: () -> Unit,
    actions: WatchActions,
) {
    val nav = rememberSwipeDismissableNavController()
    // The host keeps the destinations of its first composition. Plain
    // parameters would stay at the values from the start of the app.
    val currentState by rememberUpdatedState(state)
    val currentTrack by rememberUpdatedState(track)
    val currentWarnings by rememberUpdatedState(warnings)
    val currentProblem by rememberUpdatedState(problem)
    val currentActions by rememberUpdatedState(actions)
    MaterialTheme {
        AppScaffold {
            SwipeDismissableNavHost(nav, startDestination = Routes.HOME) {
                composable(Routes.HOME) {
                    HomeScreen(
                        currentState, currentTrack, currentProblem, currentActions,
                        onMarker = { nav.navigate(Routes.MARKER) },
                        onTeams = { nav.navigate(Routes.TEAMS) },
                    )
                }
                composable(Routes.MARKER) { MarkerScreen(currentProblem, currentActions) }
                composable(Routes.OUTCOME) {
                    currentState.outcome?.let { OutcomeScreen(it, currentActions, onDone = { nav.popBackStack() }) }
                }
                composable(Routes.TEAMS) {
                    TeamsScreen(
                        currentState, currentWarnings, currentProblem, currentActions,
                        onTeam = { nav.navigate(Routes.team(it)) },
                    )
                }
                composable(Routes.TEAM) { entry ->
                    val id = entry.arguments?.getString("id").orEmpty()
                    TeamScreen(currentState, id, currentActions, onStep = { nav.navigate("${Routes.team(id)}/${it.name}") })
                }
                composable(Routes.TEAM_STEP) { entry ->
                    TeamStepScreen(
                        currentState,
                        entry.arguments?.getString("id").orEmpty(),
                        TeamStep.of(entry.arguments?.getString("step")),
                        currentActions,
                    )
                }
            }
        }
    }
    LaunchedEffect(target) {
        val route = when (target?.action) {
            StartAction.TEAMS -> Routes.TEAMS
            StartAction.MARKER -> Routes.MARKER
            StartAction.HOME -> Routes.HOME
            else -> null
        }
        route?.let {
            nav.popBackStack(Routes.HOME, inclusive = false)
            if (it != Routes.HOME) nav.navigate(it)
            if (it == Routes.TEAMS) target?.teamId?.let { id -> nav.navigate(Routes.team(id)) }
        }
        if (target != null) onTargetOpened()
    }
    // A new action opens its screen; the result only changes what it shows.
    LaunchedEffect(state.outcome?.id) {
        state.outcome?.let {
            nav.navigate(Routes.OUTCOME) {
                popUpTo(if (it.team == null) Routes.HOME else Routes.TEAMS)
                launchSingleTop = true
            }
        }
    }
    // A saved step goes on with the team by itself: every tap counts.
    LaunchedEffect(state.outcome?.id, state.outcome?.reply) {
        val team = state.outcome?.takeIf { it.reply?.status == WearReply.Status.OK }?.team
        if (team == null || nav.currentDestination?.route != Routes.OUTCOME) return@LaunchedEffect
        nav.popBackStack()
        team.id?.let { nav.navigate(Routes.team(it)) }
    }
}

/**
 * Shrinks items earlier and further than the default. With that one, buttons
 * over the full width still reach beyond a round edge (RoundDisplayTest).
 */
private val roundEdge = ScalingLazyColumnDefaults.scalingParams(
    edgeScale = 0.35f,
    minTransitionArea = 0.5f,
    maxTransitionArea = 0.7f,
)

/**
 * Scrolling list with the edge handling of a round display.
 *
 * @param center item in the middle at first; the ones before it must fit above
 */
@Composable
fun WatchList(center: Int = 0, content: ScalingLazyListScope.() -> Unit) {
    val listState = rememberScalingLazyListState(initialCenterItemIndex = center)
    ScreenScaffold(scrollState = listState) { padding ->
        ScalingLazyColumn(
            state = listState,
            contentPadding = padding,
            scalingParams = roundEdge,
            modifier = Modifier.fillMaxSize(),
            content = content,
        )
    }
}

@Composable
private fun HomeScreen(
    state: WatchUiState,
    track: WatchTrack?,
    problem: Int?,
    actions: WatchActions,
    onMarker: () -> Unit,
    onTeams: () -> Unit,
) {
    val phone = state.phone
    WatchList {
        item { Title(state) }
        // Without a firecall the title says so already.
        if (phone?.firecall != null && state.reachable != true) {
            item { Hint(stringResource(if (state.reachable == null) R.string.loading else R.string.no_phone)) }
        }
        (state.error ?: phone?.error)?.let { error ->
            item { Hint(stringResource(errorText(error)), isError = true) }
        }
        problem?.let { item { Hint(stringResource(it), isError = true) } }
        val hasTeams = state.teams?.trupps?.isNotEmpty() == true
        // Teams on a mission come first, the mere entry stands with the other functions.
        if (hasTeams) item { TeamsButton(state.teams, onTeams) }
        phone?.radiacode?.let { item { Radiacode(it) } }
        phone?.gas?.let { item { Gas(it) } }

        if (track != null) {
            item { TrackStatus(track) }
            controls(track.paused, enabled = true, onPause = actions::pauseTrack, onStop = actions::stopTrack)
        }
        if (state.pendingPoints > 0) {
            item { Hint(pluralStringResource(R.plurals.points_pending, state.pendingPoints, state.pendingPoints)) }
        }
        val recordings = phone?.recordings.orEmpty()
        recordings.forEach { item { Status(stringResource(modeText(it.mode)), it.paused) } }
        if (recordings.isNotEmpty()) {
            controls(
                recordings.all { it.paused },
                enabled = !state.busy,
                onPause = { actions.execute(if (it) WearCommand.PAUSE else WearCommand.RESUME) },
                onStop = { actions.execute(WearCommand.STOP) },
            )
        }
        // Below the controls: a running recording must stay within reach.
        setupHelp(state)?.let { help ->
            item { Hint(stringResource(help.text)) }
            if (help.opensStore) {
                item { WideButton(stringResource(R.string.open_store_on_phone)) { actions.openStoreOnPhone() } }
            }
            item { WideButton(stringResource(R.string.retry_connection)) { actions.retryConnection() } }
        }
        if (phone?.firecall != null && phone.canWrite && phone.signedIn) {
            item { WideButton(stringResource(R.string.assistant)) { actions.askAssistant() } }
            item { WideButton(stringResource(R.string.marker), onClick = onMarker) }
            item { WideButton(stringResource(R.string.diary)) { actions.dictateDiaryEntry() } }
        }
        if (phone?.firecall != null && !hasTeams) item { TeamsButton(state.teams, onTeams) }
        startable(phone, track).forEach { mode ->
            item { WideButton(stringResource(startText(mode)), enabled = !state.busy) { actions.start(mode) } }
        }
    }
}

@Composable
private fun MarkerScreen(problem: Int?, actions: WatchActions) = WatchList {
    item { Text(stringResource(R.string.marker), style = MaterialTheme.typography.titleMedium) }
    problem?.let { item { Hint(stringResource(it), isError = true) } }
    item { WideButton(stringResource(R.string.marker_named)) { if (actions.mayLocate()) actions.dictateMarker() } }
    item { WideButton(stringResource(R.string.marker_unnamed)) { if (actions.mayLocate()) actions.addUnnamedMarker() } }
}

@Composable
private fun OutcomeScreen(outcome: Outcome, actions: WatchActions, onDone: () -> Unit) = WatchList {
    val reply = outcome.reply
    if (outcome.text.isNotEmpty()) item { Hint(outcome.text) }
    when (reply?.status) {
        null, WearReply.Status.PENDING -> {
            item { CircularProgressIndicator() }
            item { Hint(stringResource(if (outcome.isAssistant) R.string.assistant_thinking else R.string.sending)) }
        }
        WearReply.Status.OK -> {
            item {
                Text(
                    reply.message ?: stringResource(R.string.saved),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (outcome.isAssistant) {
                item { WideButton(stringResource(R.string.assistant_listen)) { actions.askAssistant() } }
            }
            item { WideButton(stringResource(R.string.done), onClick = onDone) }
        }
        WearReply.Status.FAILED -> {
            item {
                Hint(reply.message ?: stringResource(errorText(reply.error ?: WearError.FAILED)), isError = true)
            }
            item { WideButton(stringResource(R.string.retry), onClick = outcome.retry) }
        }
    }
}

private fun ScalingLazyListScope.controls(
    paused: Boolean,
    enabled: Boolean,
    onPause: (Boolean) -> Unit,
    onStop: () -> Unit,
) {
    item {
        WideButton(stringResource(if (paused) R.string.resume else R.string.pause), enabled) { onPause(!paused) }
    }
    item {
        FilledTonalButton(
            onClick = onStop,
            enabled = enabled,
            modifier = Modifier.fillMaxWidth(),
            label = { Text(stringResource(R.string.stop)) },
        )
    }
}

@Composable
fun WideButton(text: String, enabled: Boolean = true, onClick: () -> Unit) = Button(
    onClick = onClick,
    enabled = enabled,
    modifier = Modifier.fillMaxWidth(),
    label = { Text(text) },
)

@Composable
private fun Title(state: WatchUiState) {
    val firecall = state.phone?.firecall
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        Text(
            text = firecall?.name
                ?: stringResource(
                    when (state.reachable) {
                        null -> R.string.loading
                        false -> R.string.no_phone
                        true -> R.string.no_firecall
                    },
                ),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
        )
        val time = if (firecall?.endedAt != null) stringResource(R.string.firecall_ended)
        else elapsedText(firecall?.startedAt, System.currentTimeMillis())
        time?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
}

@Composable
private fun Radiacode(values: RadiacodeValues) = Values(
    title = stringResource(R.string.radiacode),
    connected = values.connected,
    lines = listOfNotNull(
        values.doseRateUSvH?.let { stringResource(R.string.dose_rate, number(it, 3)) },
        values.cps?.let { stringResource(R.string.counts, number(it, 1)) },
    ),
)

@Composable
private fun Gas(values: GasValues) = Values(
    title = stringResource(R.string.gas),
    connected = values.connected,
    lines = values.values,
    warning = values.status,
)

@Composable
private fun Values(title: String, connected: Boolean, lines: List<String>, warning: String? = null) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.labelSmall)
        warning?.let { Hint(it, isError = true) }
        lines.forEach { Text(it, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center) }
        if (!connected) Hint(stringResource(R.string.device_connecting))
        else if (lines.isEmpty()) Hint(stringResource(R.string.no_value))
    }
}

@Composable
private fun TrackStatus(track: WatchTrack) = Status(
    title = stringResource(R.string.gps_watch),
    paused = track.paused,
    detail = if (track.points == 0) stringResource(R.string.waiting_for_gps)
    else pluralStringResource(R.plurals.points, track.points, track.points),
)

@Composable
private fun Status(title: String, paused: Boolean, detail: String? = null) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.labelMedium)
        Text(
            stringResource(if (paused) R.string.paused else R.string.recording),
            style = MaterialTheme.typography.bodySmall,
        )
        detail?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
}

@Composable
fun Hint(text: String, isError: Boolean = false) = Text(
    text = text,
    style = MaterialTheme.typography.bodySmall,
    color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
    textAlign = TextAlign.Center,
    modifier = Modifier.fillMaxWidth(),
)

private fun number(value: Double, digits: Int): String = NumberFormat.getNumberInstance().apply {
    minimumFractionDigits = digits
    maximumFractionDigits = digits
}.format(value)

private fun modeText(mode: RecordingMode) = when (mode) {
    RecordingMode.GPS -> R.string.gps_phone
    RecordingMode.RADIACODE -> R.string.radiacode
    RecordingMode.GAS -> R.string.gas
}

private fun startText(mode: RecordingMode) = when (mode) {
    RecordingMode.GPS -> R.string.start_gps
    RecordingMode.RADIACODE -> R.string.start_radiacode
    RecordingMode.GAS -> R.string.start_gas
}

fun errorText(error: WearError) = when (error) {
    WearError.NOT_SIGNED_IN -> R.string.error_not_signed_in
    WearError.NO_FIRECALL -> R.string.error_no_firecall
    WearError.READ_ONLY -> R.string.error_read_only
    WearError.NO_DEVICE -> R.string.error_no_device
    WearError.ALREADY_RECORDING -> R.string.error_already_recording
    WearError.NOT_RECORDING -> R.string.error_not_recording
    WearError.WRITE_FAILED -> R.string.error_write_failed
    WearError.OTHER_FIRECALL -> R.string.error_other_firecall
    WearError.NO_NETWORK -> R.string.error_no_network
    WearError.NOT_ALLOWED -> R.string.error_not_allowed
    WearError.OPEN_PHONE_APP -> R.string.error_open_phone_app
    WearError.FAILED -> R.string.error_failed
}
