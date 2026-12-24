package at.ffnd.einsatzkarte.watch

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import at.ffnd.einsatzkarte.wearlink.GasValues
import at.ffnd.einsatzkarte.wearlink.RadiacodeValues
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import java.text.NumberFormat

@Composable
fun WatchScreen(
    state: WatchUiState,
    track: WatchTrack?,
    locationDenied: Boolean,
    onStart: (RecordingMode) -> Unit,
    onPhoneCommand: (WearCommand) -> Unit,
    onPauseTrack: (Boolean) -> Unit,
    onStopTrack: () -> Unit,
) {
    val phone = state.phone
    MaterialTheme {
        AppScaffold {
            val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
            ScreenScaffold(scrollState = listState) { padding ->
                ScalingLazyColumn(
                    state = listState,
                    contentPadding = padding,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    item { Title(state) }
                    if (state.reachable == false) item { Hint(stringResource(R.string.no_phone)) }
                    (state.error ?: phone?.error)?.let { error ->
                        item { Hint(stringResource(errorText(error)), isError = true) }
                    }
                    if (locationDenied) item { Hint(stringResource(R.string.location_denied), isError = true) }
                    phone?.radiacode?.let { item { Radiacode(it) } }
                    phone?.gas?.let { item { Gas(it) } }

                    if (track != null) {
                        item { TrackStatus(track) }
                        controls(track.paused, enabled = true, onPause = onPauseTrack, onStop = onStopTrack)
                    }
                    if (state.pendingPoints > 0) {
                        item { Hint(pluralStringResource(R.plurals.points_pending, state.pendingPoints, state.pendingPoints)) }
                    }
                    phone?.recording?.let { recording ->
                        item { Status(stringResource(modeText(recording.mode)), recording.paused) }
                        controls(
                            recording.paused,
                            enabled = !state.busy,
                            onPause = { onPhoneCommand(if (it) WearCommand.PAUSE else WearCommand.RESUME) },
                            onStop = { onPhoneCommand(WearCommand.STOP) },
                        )
                    }
                    startable(phone, track).forEach { mode ->
                        item {
                            WideButton(stringResource(startText(mode)), enabled = !state.busy) { onStart(mode) }
                        }
                    }
                }
            }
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
private fun WideButton(text: String, enabled: Boolean, onClick: () -> Unit) = Button(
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
                ?: stringResource(if (state.reachable == null) R.string.loading else R.string.no_firecall),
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
private fun Hint(text: String, isError: Boolean = false) = Text(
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

private fun errorText(error: WearError) = when (error) {
    WearError.NOT_SIGNED_IN -> R.string.error_not_signed_in
    WearError.NO_FIRECALL -> R.string.error_no_firecall
    WearError.READ_ONLY -> R.string.error_read_only
    WearError.NO_DEVICE -> R.string.error_no_device
    WearError.ALREADY_RECORDING -> R.string.error_already_recording
    WearError.NOT_RECORDING -> R.string.error_not_recording
    WearError.WRITE_FAILED -> R.string.error_write_failed
    WearError.OPEN_PHONE_APP -> R.string.error_open_phone_app
    WearError.FAILED -> R.string.error_failed
}
