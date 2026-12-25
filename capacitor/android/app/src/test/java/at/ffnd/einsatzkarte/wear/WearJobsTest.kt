package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearReply
import org.junit.Assert.assertEquals
import org.junit.Test

class WearJobsTest {
    private val jobs = WearJobs(capacity = 2)
    private val replies = mutableListOf<WearReply>()
    private var starts = 0
    private var finish: (WearReply) -> Unit = {}

    private fun ask(id: String = "a") = jobs.run(id, { starts++; finish = it }) { replies += it }

    @Test
    fun `runs a repeated request only once`() {
        ask()() // Stops waiting, like a request that has been answered with PENDING.
        ask()
        finish(WearReply.ok("x"))
        ask()
        assertEquals(1, starts)
        assertEquals(listOf(WearReply.ok("x"), WearReply.ok("x")), replies)
    }

    @Test
    fun `lets a failed request be tried again`() {
        ask()
        finish(WearReply.failed(WearError.NO_NETWORK))
        ask()
        assertEquals(2, starts)
    }

    @Test
    fun `forgets finished requests before running ones`() {
        ask("running")
        ask("done")
        finish(WearReply.ok())
        ask("third")
        ask("running")
        assertEquals(3, starts)
        ask("done")
        assertEquals(4, starts)
    }
}
