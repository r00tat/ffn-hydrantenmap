package at.ffnd.einsatzkarte.watch

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearFirecall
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
    fun `offers the teams without a team and says how to get one`() {
        show()
        val firecall = WearFirecall("fc1", "B2")
        state = WatchUiState(WearState(firecall, signedIn = true), reachable = true)
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Breathing apparatus"))
        compose.onNodeWithText("Breathing apparatus").performClick()
        compose.onNodeWithText("No data yet. Open the Einsatzkarte on your phone.").assertExists()

        val teams = """{"firecallId":"fc1","firecallName":"B2","generatedAt":1,"canWrite":true,"trupps":[]}"""
        state = WatchUiState(WearState(firecall, signedIn = true, atemschutz = teams), reachable = true)
        compose.onNodeWithText("No teams yet. Create one on your phone under breathing apparatus.").assertExists()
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
        override fun runTeamAction(input: TeamActionInput) = Unit
        override fun setWarnings(enabled: Boolean) = Unit
    }
}
