package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.RadiacodeValues
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import at.ffnd.einsatzkarte.wearlink.WearFirecall
import at.ffnd.einsatzkarte.wearlink.WearRecording
import at.ffnd.einsatzkarte.wearlink.WearState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchRulesTest {
    private val online = WearState(
        firecall = WearFirecall("fc1", "B2"),
        canWrite = true,
        radiacode = RadiacodeValues(true, 0.1, 5.0),
        canStart = setOf(RecordingMode.GPS, RecordingMode.RADIACODE),
    )

    @Test
    fun `without the phone only the track remains and no measured value`() {
        val offline = online.offline()
        assertEquals(setOf(RecordingMode.GPS), offline.canStart)
        assertNull(offline.radiacode)
        assertEquals("B2", offline.firecall?.name)
        assertTrue(online.copy(canWrite = false).offline().canStart.isEmpty())
    }

    @Test
    fun `offers next to a recording what the phone allows`() {
        assertEquals(online.canStart, startable(online, null))
        assertTrue(startable(online, WatchTrack("t")).isEmpty())
        val measuring = online.copy(
            recordings = listOf(WearRecording(RecordingMode.GAS, false)),
            canStart = setOf(RecordingMode.RADIACODE),
        )
        assertEquals(setOf(RecordingMode.RADIACODE), startable(measuring, null))
    }

    @Test
    fun `shows the time since the alarm`() {
        assertEquals("1:05", elapsedText(0L, 65 * 60_000L))
        assertNull(elapsedText(0L, 24 * 60 * 60_000L))
        assertNull(elapsedText(100L, 0L))
        assertNull(elapsedText(null, 0L))
    }

    @Test
    fun `filters inaccurate and too dense fixes`() {
        val filter = PointFilter()
        val point = TrackPoint(47.9, 16.8)
        assertFalse(filter.accept(point, 300f, 0L))
        assertTrue(filter.accept(point, 5f, 0L))
        assertFalse(filter.accept(point, 5f, 2_000L))
        assertTrue(filter.accept(TrackPoint(47.9001, 16.8), 5f, 3_000L))
        assertTrue(filter.accept(TrackPoint(47.9001, 16.8), null, 18_000L))
    }
}
