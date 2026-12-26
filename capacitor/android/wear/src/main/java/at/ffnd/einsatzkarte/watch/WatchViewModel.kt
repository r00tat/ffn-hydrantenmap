package at.ffnd.einsatzkarte.watch

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.ffnd.einsatzkarte.homescreen.TruppAction
import at.ffnd.einsatzkarte.wearlink.AssistantRequest
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearNote
import at.ffnd.einsatzkarte.wearlink.WearPaths
import at.ffnd.einsatzkarte.wearlink.WearReply
import at.ffnd.einsatzkarte.wearlink.WearState
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

data class WatchUiState(
    /** Last answer of the phone, possibly of an earlier start of the app. */
    val phone: WearState? = null,
    /** `null` until the phone has answered or failed to for the first time. */
    val reachable: Boolean? = null,
    /** Only set while [reachable] is `false`. */
    val connectionProblem: ConnectionProblem? = null,
    val pendingPoints: Int = 0,
    /** Result of the last button press. */
    val error: WearError? = null,
    /** A command is on its way: another press must not send it twice. */
    val busy: Boolean = false,
    /** The action shown on its own screen. */
    val outcome: Outcome? = null,
)

/** @param retry sends the same request again, which the phone recognizes */
data class Outcome(
    /** Stays the same for another attempt. */
    val id: String,
    val isAssistant: Boolean,
    /** What was dictated, so that it is not lost if sending fails. */
    val text: String,
    /** `null` while it is under way. */
    val reply: WearReply? = null,
    val retry: () -> Unit,
)

class WatchViewModel(application: Application) : AndroidViewModel(application) {
    private val app = WatchApp.get(application)
    private val mutableState = MutableStateFlow(WatchUiState(phone = app.lastState()))
    val state: StateFlow<WatchUiState> = mutableState.asStateFlow()

    /** Of the current conversation, for follow-up questions. */
    private var exchanges = emptyList<AssistantRequest.Exchange>()
    private var exchangesFirecall: String? = null

    private val retries = Channel<Unit>(Channel.CONFLATED)

    /** Asks the phone at once and shows that something is happening. */
    fun retryConnection() {
        mutableState.update { it.copy(reachable = null, connectionProblem = null, error = null) }
        retries.trySend(Unit)
    }

    /** Runs while the app is visible. */
    suspend fun poll() {
        while (true) {
            onAnswer(app.phone.state())
            // The alarm may be late, the open app is not.
            app.warnings.check(state.value.phone?.teams)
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
            withTimeoutOrNull(POLL_MS) { retries.receive() }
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

    fun addMarker(name: String) {
        var position: TrackPoint? = null
        val id = UUID.randomUUID().toString()
        val createdAt = System.currentTimeMillis()
        act(name) { firecallId ->
            // Kept for another attempt: the user may have walked on.
            val at = position ?: Positions.current(getApplication(), MARKER_FIX_MS)
                ?: return@act WearReply.failed(WearError.FAILED, text(R.string.no_position))
            position = at
            note(WearNote(id, firecallId, WearNote.Kind.MARKER, name, createdAt, at))
        }
    }

    fun addDiaryEntry(entry: String) {
        val id = UUID.randomUUID().toString()
        val createdAt = System.currentTimeMillis()
        act(entry) { firecallId -> note(WearNote(id, firecallId, WearNote.Kind.DIARY, entry, createdAt)) }
    }

    fun ask(question: String) {
        val id = UUID.randomUUID().toString()
        act(question, isAssistant = true) { firecallId ->
            if (exchangesFirecall != firecallId) exchanges = emptyList()
            exchangesFirecall = firecallId
            val position = Positions.current(getApplication(), ASSISTANT_FIX_MS)
            val request = AssistantRequest(id, firecallId, question, position, exchanges)
            app.phone.act(WearPaths.ASSISTANT, request.toBytes())?.also { reply ->
                val answer = reply.message
                if (reply.status == WearReply.Status.OK && answer != null) {
                    exchanges = (exchanges + AssistantRequest.Exchange(question, answer)).takeLast(MAX_EXCHANGES)
                }
            }
        }
    }

    fun runTeamAction(
        teamId: String,
        action: TruppAction,
        timeMs: Long,
        pressure: Int?,
        atTarget: Boolean,
        retreat: Boolean,
    ) {
        val id = UUID.randomUUID().toString()
        act("") { firecallId ->
            app.phone.act(
                WearPaths.TRUPP,
                teamRequest(id, firecallId, teamId, action, timeMs, pressure, atTarget, retreat),
            )
        }
    }

    fun setWarnings(enabled: Boolean) = app.warnings.setEnabled(enabled, state.value.phone?.teams)

    private suspend fun note(note: WearNote) = app.phone.act(WearPaths.NOTE, note.toBytes())

    /** Shows the progress of [send]. It continues when the user leaves the app. */
    private fun act(text: String, isAssistant: Boolean = false, send: suspend (firecallId: String) -> WearReply?) {
        // Kept for another attempt, which must not end up in a different firecall.
        val firecallId = state.value.phone?.firecall?.id
        val outcomeId = UUID.randomUUID().toString()
        fun attempt() {
            val current = state.value.outcome
            if (current != null && current.reply == null) return
            val outcome = Outcome(outcomeId, isAssistant, text, retry = ::attempt)
            mutableState.update { it.copy(outcome = outcome) }
            app.scope.launch {
                val reply = if (firecallId == null) WearReply.failed(WearError.NO_FIRECALL) else send(firecallId)
                mutableState.update {
                    it.copy(outcome = outcome.copy(reply = reply ?: WearReply.failed(WearError.FAILED, text(R.string.no_answer))))
                }
            }
        }
        attempt()
    }

    private suspend fun onAnswer(answer: WearState?) {
        val problem = if (answer == null) app.phone.diagnose() else null
        mutableState.update {
            it.copy(phone = answer ?: it.phone?.offline(), reachable = answer != null, connectionProblem = problem)
        }
        // Allows starting a track later without the phone.
        answer?.let(app::remember)
    }

    private fun text(id: Int) = getApplication<Application>().getString(id)

    private companion object {
        const val POLL_MS = 2_000L
        const val MARKER_FIX_MS = 20_000L

        /** Without a position the assistant uses the scene. */
        const val ASSISTANT_FIX_MS = 5_000L
        const val MAX_EXCHANGES = 5
    }
}
