package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.WearFirecall
import at.ffnd.einsatzkarte.wearlink.WearState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SetupHelpTest {
    private val firecall = WearFirecall("fc1", "B2")

    @Test
    fun `explains each connection problem`() {
        fun help(problem: ConnectionProblem) = setupHelp(WatchUiState(reachable = false, connectionProblem = problem))
        assertEquals(SetupHelp.CONNECT_PHONE, help(ConnectionProblem.NO_PHONE))
        assertEquals(SetupHelp.INSTALL_APP, help(ConnectionProblem.NO_APP))
        assertEquals(SetupHelp.OPEN_APP, help(ConnectionProblem.NO_ANSWER))
    }

    @Test
    fun `asks for the sign-in before the firecall`() {
        assertEquals(SetupHelp.SIGN_IN, setupHelp(WatchUiState(WearState(), reachable = true)))
        assertEquals(SetupHelp.SELECT_FIRECALL, setupHelp(WatchUiState(WearState(signedIn = true), reachable = true)))
    }

    @Test
    fun `is silent while connecting and when all is well`() {
        assertNull(setupHelp(WatchUiState()))
        assertNull(setupHelp(WatchUiState(WearState(firecall, signedIn = true), reachable = true)))
    }
}
