package at.ffnd.einsatzkarte.homescreen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.TimeZone

class EinsatzWidgetModelTest {

    private val vienna = TimeZone.getTimeZone("Europe/Vienna")
    private val hour = 60L * 60L * 1000L

    private fun data(dateMs: Long?, abrueckenMs: Long? = null) = EinsatzWidgetData(
        id = "x",
        name = "T1",
        art = "einsatz",
        description = "",
        dateMs = dateMs,
        abrueckenMs = abrueckenMs,
        updatedAtMs = 0L,
    )

    @Test
    fun runsWithinTheLimitWithoutAbruecken() {
        val now = 1_800_000_000_000L
        assertEquals(EinsatzPhase.RUNNING, EinsatzWidgetModel.phase(data(now - 2 * hour), now))
    }

    @Test
    fun endsWithAbrueckenOrAfterTheLimit() {
        val now = 1_800_000_000_000L
        assertEquals(EinsatzPhase.ENDED, EinsatzWidgetModel.phase(data(now - hour, now), now))
        assertEquals(EinsatzPhase.ENDED, EinsatzWidgetModel.phase(data(now - 25 * hour), now))
        assertEquals(EinsatzPhase.ENDED, EinsatzWidgetModel.phase(data(null), now))
    }

    @Test
    fun formatsDurations() {
        assertEquals("45 min", EinsatzWidgetModel.formatDuration(45 * 60_000L))
        assertEquals("2 h 05 min", EinsatzWidgetModel.formatDuration(125 * 60_000L))
        assertEquals("0 min", EinsatzWidgetModel.formatDuration(-1L))
    }

    @Test
    fun formatsTheAlarmTimeWithDateOnlyForOtherDays() {
        val alarm = FirecallTimeParser.parse("2026-12-18T13:32:00.000Z")!!
        val sameDay = FirecallTimeParser.parse("2026-12-18T20:00:00.000Z")!!
        val nextDay = FirecallTimeParser.parse("2026-12-19T08:00:00.000Z")!!
        assertEquals("14:32", EinsatzWidgetModel.formatAlarmTime(alarm, sameDay, vienna))
        assertEquals("18.12. 14:32", EinsatzWidgetModel.formatAlarmTime(alarm, nextDay, vienna))
    }

    @Test
    fun parsesIsoTimestamps() {
        assertEquals(1_797_600_000_000L, FirecallTimeParser.parse("2026-12-18T13:20:00.000Z"))
        assertEquals(1_797_600_000_000L, FirecallTimeParser.parse("2026-12-18T14:20:00+01:00"))
    }

    @Test
    fun parsesGermanTimestampsInTheLocalZone() {
        assertEquals(
            FirecallTimeParser.parse("2026-12-18T13:20:00.000Z"),
            FirecallTimeParser.parse("18.12.2026 14:20:00", vienna),
        )
        assertEquals(
            FirecallTimeParser.parse("2026-12-18T13:20:00.000Z"),
            FirecallTimeParser.parse("2026-12-18T14:20", vienna),
        )
    }

    @Test
    fun ignoresEmptyOrUnreadableValues() {
        assertNull(FirecallTimeParser.parse(null))
        assertNull(FirecallTimeParser.parse(""))
        assertNull(FirecallTimeParser.parse("gestern"))
        assertNull(FirecallTimeParser.parse("2026-12-18T13:20:00.000Z trailing"))
    }
}
