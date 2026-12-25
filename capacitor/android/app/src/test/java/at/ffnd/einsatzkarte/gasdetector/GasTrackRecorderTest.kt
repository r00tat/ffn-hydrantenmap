package at.ffnd.einsatzkarte.gasdetector

import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.radiacode.track.SampleRate
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Same cases as `useGasPointRecorder.test.ts`. */
class GasTrackRecorderTest {
    private var now = 1_000_000L
    private val written = mutableListOf<GasReading>()
    private val recorder = GasTrackRecorder(
        TrackConfig(
            firecallId = "fc", layerId = "layer", sampleRate = SampleRate.fromString("normal"),
            deviceLabel = "X-am", creator = "", firestoreDb = "",
        ),
        { _, reading, _ -> written += reading },
        { now },
    )
    private val here = LatLng(47.9, 16.8)

    private fun reading(value: Double, state: Int = 0, updatedAt: Long = now) =
        GasReading(now, listOf(GasChannel(0, "CO", "", "ppm", value, 0, state, updatedAt)))

    @Test
    fun writesTheFirstPointAtOnceAndThenWaitsForTheInterval() {
        recorder.onReading(reading(1.0), here)
        now += 3_000
        recorder.onReading(reading(2.0), here)
        assertEquals(1, written.size)
        now += 12_000
        recorder.onReading(reading(3.0), here)
        assertEquals(2, written.size)
    }

    @Test
    fun writesImmediatelyWhenAnAlarmStarts() {
        recorder.onReading(reading(1.0), here)
        now += 1_500
        recorder.onReading(reading(40.0, state = 0x0002), here)
        assertEquals("CO: A1", written.last().statusText())
    }

    @Test
    fun waitsForAPosition() {
        recorder.onReading(reading(1.0), null)
        assertEquals(0, written.size)
        recorder.onReading(reading(1.0), here)
        assertEquals(1, written.size)
    }

    @Test
    fun writesNoStaleValue() {
        recorder.onReading(reading(1.0, updatedAt = now - GasReading.STALE_AFTER_MS - 1), here)
        assertNull(written.single().channels.single().value)
    }

    @Test
    fun writesNothingWhilePausedNotEvenAnAlarm() {
        recorder.onReading(reading(1.0), here)
        recorder.paused = true
        now += 20_000
        recorder.onReading(reading(40.0, state = 0x0002), here)
        assertEquals(1, written.size)
        recorder.paused = false
        recorder.onReading(reading(40.0, state = 0x0002), here)
        assertEquals(2, written.size)
    }
}
