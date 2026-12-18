package at.ffnd.einsatzkarte.homescreen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WidgetActionBusTest {

    /** Hält die geplanten Blöcke fest, statt zu warten; [fire] löst sie aus. */
    private class ManualScheduler : WidgetActionBus.Scheduler {
        val scheduled = mutableListOf<Pair<Long, () -> Unit>>()
        override fun schedule(delayMs: Long, block: () -> Unit) {
            scheduled += delayMs to block
        }
        fun fire() {
            val blocks = scheduled.toList()
            scheduled.clear()
            blocks.forEach { it.second() }
        }
    }

    private class Recorder : WidgetActionBus.Callbacks {
        val results = mutableListOf<Pair<Boolean, String?>>()
        var fallbacks = 0
        override fun onResult(ok: Boolean, message: String?) {
            results += ok to message
        }
        override fun onFallback() {
            fallbacks++
        }
    }

    @Test
    fun answerBeforeTimeoutReportsResultAndNoFallback() {
        val scheduler = ManualScheduler()
        val bus = WidgetActionBus(scheduler)
        val recorder = Recorder()

        bus.dispatch("a1", { true }, recorder)
        assertEquals(WidgetActionBus.TIMEOUT_MS, scheduler.scheduled.single().first)
        bus.complete("a1", true, "gespeichert")
        scheduler.fire()

        assertEquals(listOf(true to "gespeichert"), recorder.results)
        assertEquals(0, recorder.fallbacks)
    }

    @Test
    fun timeoutFallsBackOnceAndIgnoresLateAnswer() {
        val scheduler = ManualScheduler()
        val bus = WidgetActionBus(scheduler)
        val recorder = Recorder()

        bus.dispatch("a2", { true }, recorder)
        scheduler.fire()
        bus.complete("a2", false, "zu spät")
        scheduler.fire()

        assertEquals(1, recorder.fallbacks)
        assertEquals(emptyList<Pair<Boolean, String?>>(), recorder.results)
    }

    @Test
    fun dispatchWithoutReceiverFallsBackImmediately() {
        val scheduler = ManualScheduler()
        val bus = WidgetActionBus(scheduler)
        val recorder = Recorder()

        bus.dispatch("a3", { false }, recorder)

        assertEquals(1, recorder.fallbacks)
        assertEquals(0, scheduler.scheduled.size)
        bus.complete("a3", true, null)
        assertEquals(emptyList<Pair<Boolean, String?>>(), recorder.results)
    }

    @Test
    fun answersAreMatchedById() {
        val scheduler = ManualScheduler()
        val bus = WidgetActionBus(scheduler)
        val first = Recorder()
        val second = Recorder()

        bus.dispatch("x", { true }, first)
        bus.dispatch("y", { true }, second)
        bus.complete("y", true, null)
        scheduler.fire()

        assertEquals(1, first.fallbacks)
        assertEquals(listOf(true to null as String?), second.results)
        assertNull(second.results.single().second)
    }

    @Test
    fun fallbackOpensThePageOfTheWidget() {
        assertEquals("/einteilung", WidgetActionIntents.pathFor("zusagen"))
        assertEquals("/atemschutzueberwachung", WidgetActionIntents.pathFor("atemschutz"))
        assertNull(WidgetActionIntents.pathFor("unbekannt"))
    }
}
