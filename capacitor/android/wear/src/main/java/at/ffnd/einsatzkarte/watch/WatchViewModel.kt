package at.ffnd.einsatzkarte.watch

import android.app.Application
import android.content.Context
import androidx.core.content.edit
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearState
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class WatchUiState(
    /** Last answer of the phone, possibly of an earlier start of the app. */
    val phone: WearState? = null,
    /** `null` until the phone has answered or failed to for the first time. */
    val reachable: Boolean? = null,
    val pendingPoints: Int = 0,
    /** Result of the last button press. */
    val error: WearError? = null,
    /** A command is on its way: another press must not send it twice. */
    val busy: Boolean = false,
)

class WatchViewModel(application: Application) : AndroidViewModel(application) {
    private val app = WatchApp.get(application)
    private val prefs = application.getSharedPreferences("phone", Context.MODE_PRIVATE)
    private val mutableState = MutableStateFlow(WatchUiState(phone = lastKnown()))
    val state: StateFlow<WatchUiState> = mutableState.asStateFlow()

    /** Runs while the app is visible. */
    suspend fun poll() {
        while (true) {
            onAnswer(app.phone.state())
            val pending = withContext(Dispatchers.IO) {
                try {
                    if (state.value.reachable == true && app.files.ids().isNotEmpty()) {
                        app.upload.run { TrackService.track.value?.id }
                    }
                } catch (e: IOException) {
                    // Tried again in a moment, the points stay on the watch.
                }
                app.files.pending()
            }
            mutableState.update { it.copy(pendingPoints = pending) }
            delay(POLL_MS)
        }
    }

    fun execute(command: WearCommand) {
        if (state.value.busy) return
        mutableState.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            val answer = app.phone.execute(command)
            onAnswer(answer)
            mutableState.update {
                it.copy(busy = false, error = if (answer == null) WearError.FAILED else answer.error)
            }
        }
    }

    private fun onAnswer(answer: WearState?) {
        mutableState.update { it.copy(phone = answer ?: it.phone?.offline(), reachable = answer != null) }
        // Allows starting a track later without the phone.
        answer?.let { prefs.edit { putString(KEY, String(it.offline().copy(error = null).toBytes())) } }
    }

    private fun lastKnown(): WearState? = prefs.getString(KEY, null)?.let { WearState.parse(it.toByteArray()) }

    private companion object {
        const val POLL_MS = 2_000L
        const val KEY = "state"
    }
}
