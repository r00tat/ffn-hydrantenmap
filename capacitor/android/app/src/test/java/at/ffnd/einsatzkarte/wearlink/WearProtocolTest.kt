package at.ffnd.einsatzkarte.wearlink

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WearProtocolTest {
    private val full = WearState(
        firecall = WearFirecall("fc1", "B2 Wohnhausbrand", 1000L, null),
        canWrite = true,
        signedIn = true,
        recording = WearRecording(RecordingMode.GAS, paused = true),
        radiacode = RadiacodeValues(connected = true, doseRateUSvH = 0.12, cps = 7.5),
        gas = GasValues(connected = true, values = listOf("CO 5 ppm"), status = "O2: A1"),
        canStart = setOf(RecordingMode.GPS),
        error = WearError.READ_ONLY,
    )

    @Test
    fun `state survives the way to the watch`() {
        assertEquals(full, WearState.parse(full.toBytes()))
        assertEquals(WearState(), WearState.parse(WearState().toBytes()))
    }

    @Test
    fun `a missing measured value stays missing and never becomes 0`() {
        val state = WearState(radiacode = RadiacodeValues(true, Double.NaN, null))
        val parsed = WearState.parse(state.toBytes())!!.radiacode!!
        assertNull(parsed.doseRateUSvH)
        assertNull(parsed.cps)
    }

    @Test
    fun `values of a newer app are ignored`() {
        val json = """{"canStart":["gps","laser"],"recording":{"mode":"laser"},"error":"new","x":1}"""
        val state = WearState.parse(json.toByteArray())!!
        assertEquals(setOf(RecordingMode.GPS), state.canStart)
        assertNull(state.recording)
        assertEquals(WearError.FAILED, state.error)
    }

    @Test
    fun `an unreadable answer is no state`() {
        assertNull(WearState.parse("nope".toByteArray()))
        assertNull(PointsReply.parse("{}".toByteArray()))
    }

    @Test
    fun `points survive the way to the phone`() {
        val batch = PointsBatch("t-1", "fc1", 5L, 3, listOf(TrackPoint(47.9, 16.8)))
        assertEquals(batch, PointsBatch.parse(batch.toBytes()))
        val reply = PointsReply(4, WearError.NOT_SIGNED_IN)
        assertEquals(reply, PointsReply.parse(reply.toBytes()))
    }

    @Test
    fun `ids that would leave their folder or collection are rejected`() {
        val batch = PointsBatch("t-1", "fc1", 5L, 0, emptyList())
        assertNull(PointsBatch.parse(batch.copy(trackId = "../x").toBytes()))
        assertNull(PointsBatch.parse(batch.copy(firecallId = "a/item/b").toBytes()))
    }
}
