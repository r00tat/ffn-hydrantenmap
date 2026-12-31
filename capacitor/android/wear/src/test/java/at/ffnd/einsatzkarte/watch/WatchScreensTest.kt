package at.ffnd.einsatzkarte.watch

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.swipeUp
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearFirecall
import at.ffnd.einsatzkarte.wearlink.WearRecording
import at.ffnd.einsatzkarte.wearlink.WearReply
import at.ffnd.einsatzkarte.wearlink.WearState
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-w227dp-h227dp-round-watch")
class WatchScreensTest {
    @get:Rule
    val compose = createComposeRule()

    private var state by mutableStateOf(WatchUiState())

    private fun show() = compose.setContent {
        WatchScreens(state, null, warnings = false, problem = null, target = null, onTargetOpened = {}, actions = RecordedActions())
    }

    @Test
    fun `replaces the loading text as soon as the phone answers`() {
        show()
        compose.onNodeWithText("Connecting to phone …").assertIsDisplayed()
        state = WatchUiState(phone = WearState(firecall = WearFirecall("fc1", "B2")), reachable = true)
        compose.onNodeWithText("B2").assertIsDisplayed()
    }

    @Test
    fun `replaces the loading text if there is no phone`() {
        show()
        state = WatchUiState(reachable = false)
        compose.onNodeWithText("Phone not reachable").assertIsDisplayed()
    }

    @Test
    fun `offers another attempt and the store if the phone lacks the app`() {
        show()
        state = WatchUiState(reachable = false, connectionProblem = ConnectionProblem.NO_APP)
        val list = compose.onNode(hasScrollToNodeAction())
        list.performScrollToNode(hasText("Open Play Store on phone"))
        compose.onNodeWithText("Open Play Store on phone").performClick()
        list.performScrollToNode(hasText("Try again"))
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("store", "retry"), called)
    }

    @Test
    fun `leads a team from its creation to the return`() {
        show()
        val firecall = WearFirecall("fc1", "B2")
        fun teams(rows: String) = WearState(
            firecall, canWrite = true, signedIn = true,
            atemschutz = """{"firecallId":"fc1","firecallName":"B2","generatedAt":${System.currentTimeMillis()},"canWrite":true,"trupps":[$rows]}""",
        )
        state = WatchUiState(WearState(firecall, canWrite = true, signedIn = true), reachable = true)
        tap("Breathing apparatus")
        tap("New team")
        assertEquals(listOf("create"), called)

        // Saved: the team opens by itself, although the phone does not know it yet.
        val created = AtemschutzWidgetTrupp("t1", "", TruppStatus.BEREIT)
        val outcome = Outcome("o1", isAssistant = false, text = "", team = TeamTarget("t1"), retry = {})
        compose.mainClock.autoAdvance = false
        state = state.copy(outcome = outcome)
        advance()
        state = state.copy(outcome = outcome.copy(reply = WearReply.ok()), teamChanges = listOf(TeamChange("fc1", "t1", null, created)))
        advance()
        compose.mainClock.autoAdvance = true
        compose.onNodeWithText("300 bar").assertIsDisplayed()
        compose.onNodeWithText("−").performClick()
        compose.onNodeWithText("Start").assertIsDisplayed()
        // On the page below, reached by swiping: the crown sets the pressure.
        compose.onRoot().performTouchInput { swipeUp() }
        compose.onNodeWithText("Dismiss team").assertIsDisplayed()
        compose.onNodeWithText("Hand over to staging area").assertIsDisplayed()
        compose.onRoot().performTouchInput { swipeDown() }
        compose.onNodeWithText("Start").performClick()
        assertEquals("START 290", called.last())

        state = state.copy(phone = teams("""{"id":"t1","name":"Trupp 1","status":"imEinsatz","abmarschAt":${System.currentTimeMillis() - 65_000},"vermutet":280}"""))
        compose.onNodeWithText("Trupp 1").assertIsDisplayed()
        compose.onNodeWithText("approx. 280 bar").assertIsDisplayed()
        tap("At target")
        compose.onNodeWithText("280 bar").assertIsDisplayed()
        compose.onNodeWithText("Save").assertIsDisplayed()
        compose.onRoot().performTouchInput { swipeUp() }
        compose.onNodeWithText("Without pressure").performClick()
        assertEquals("AT_TARGET null", called.last())
    }

    @Test
    fun `starts a pressure check with the estimate`() {
        show()
        state = WatchUiState(
            WearState(
                WearFirecall("fc1", "B2"), canWrite = true, signedIn = true,
                atemschutz = """{"firecallId":"fc1","firecallName":"B2","generatedAt":${System.currentTimeMillis()},"canWrite":true,"trupps":[
                    {"id":"t1","name":"Trupp 1","status":"imEinsatz","abmarschAt":${System.currentTimeMillis() - 65_000},"vermutet":218}]}""",
            ),
            reachable = true,
        )
        tap("Breathing apparatus")
        tap("Trupp 1")
        tap("Pressure check")
        compose.onNodeWithText("210 bar").assertIsDisplayed()
        compose.onNodeWithText("Trupp 1").assertIsDisplayed()
        compose.onNodeWithText("estimated").assertIsDisplayed()
        compose.onNodeWithText("Save").performClick()
        assertEquals("REPORT 210", called.last())
    }

    @Test
    fun `asks for a new state of the teams and tells why it failed`() {
        show()
        state = WatchUiState(
            WearState(
                WearFirecall("fc1", "B2"), canWrite = true, signedIn = true,
                atemschutz = """{"firecallId":"fc1","firecallName":"B2","generatedAt":1000,"canWrite":true,"trupps":[]}""",
            ),
            reachable = true,
        )
        tap("Breathing apparatus")
        tap("Refresh")
        assertEquals(listOf("refresh"), called)
        state = state.copy(refreshingTeams = true)
        tap("Refreshing …")
        assertEquals(listOf("refresh"), called)
        state = state.copy(refreshingTeams = false, refreshProblem = WearReply.failed(WearError.FAILED, "No answer"))
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("No answer"))
        compose.onNodeWithText("No answer").assertExists()
    }

    @Test
    fun `shows both recordings with one set of controls`() {
        show()
        state = WatchUiState(
            WearState(
                WearFirecall("fc1", "B2"),
                recordings = listOf(WearRecording(RecordingMode.RADIACODE, false), WearRecording(RecordingMode.GAS, false)),
            ),
            reachable = true,
        )
        // The list only composes what is on the screen, so go to each one.
        for (text in listOf("Radiacode", "Gas measurement", "Stop")) {
            compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(text))
            compose.onNodeWithText(text).assertExists()
        }
        compose.onAllNodesWithText("Pause").assertCountEquals(1)
    }

    private fun tap(text: String) {
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(text))
        compose.onNodeWithText(text).performClick()
    }

    @Test
    fun `shows the result of an action on the screen it has opened`() {
        show()
        val outcome = Outcome("o1", isAssistant = false, text = "Fire out", retry = {})
        // Not waiting for idle: the progress indicator never is.
        compose.mainClock.autoAdvance = false
        state = WatchUiState(outcome = outcome)
        advance()
        compose.onNodeWithText("Sending …").assertExists()
        state = WatchUiState(outcome = outcome.copy(reply = WearReply.ok("Done here")))
        advance()
        compose.onNodeWithText("Done here").assertExists()
    }

    private fun advance() {
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(1_000)
    }

    private val called = mutableListOf<String>()

    private inner class RecordedActions : WatchActions {
        override fun retryConnection() { called += "retry" }
        override fun openStoreOnPhone() { called += "store" }
        override fun start(mode: RecordingMode) = Unit
        override fun execute(command: WearCommand) = Unit
        override fun pauseTrack(paused: Boolean) = Unit
        override fun stopTrack() = Unit
        override fun mayLocate() = false
        override fun dictateMarker() = Unit
        override fun addUnnamedMarker() = Unit
        override fun dictateDiaryEntry() = Unit
        override fun askAssistant() = Unit
        override fun createTeam() { called += "create" }
        override fun refreshTeams() { called += "refresh" }
        override fun runTeamStep(teamId: String, step: TeamStep, timeMs: Long, pressure: Int?) { called += "$step $pressure" }
        override fun setWarnings(enabled: Boolean) = Unit
    }
}
