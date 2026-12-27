package at.ffnd.einsatzkarte.wearlink

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WearProtocolTest {
    private val full = WearState(
        firecall = WearFirecall("fc1", "B2 Wohnhausbrand", 1000L, null),
        canWrite = true,
        signedIn = true,
        recordings = listOf(
            WearRecording(RecordingMode.RADIACODE, paused = false),
            WearRecording(RecordingMode.GAS, paused = true),
        ),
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
        assertEquals(emptyList<WearRecording>(), state.recordings)
        assertEquals(WearError.FAILED, state.error)
    }

    @Test
    fun `understands and serves an app that knows only one recording`() {
        val old = """{"recording":{"mode":"gas","paused":true}}"""
        assertEquals(listOf(WearRecording(RecordingMode.GAS, true)), WearState.parse(old.toByteArray())!!.recordings)
        assertEquals("radiacode", JSONObject(String(full.toBytes())).getJSONObject("recording").getString("mode"))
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

    @Test
    fun `carries the teams only for the firecall shown`() {
        val teams = """{"firecallId":"fc1","trupps":[{"id":"t1","name":"T 1","status":"bereit"}]}"""
        val state = WearState(firecall = WearFirecall("fc1", "B2"), atemschutz = teams)
        assertEquals("T 1", WearState.parse(state.toBytes())!!.teams!!.trupps.single().name)
        assertNull(state.copy(firecall = WearFirecall("fc2", "T1")).teams)
        assertNull(WearState().teams)
    }

    @Test
    fun `reads notes and rejects incomplete ones`() {
        val marker = WearNote("n-1", "fc1", WearNote.Kind.MARKER, "", 5L, TrackPoint(47.9, 16.8))
        assertEquals(marker, WearNote.parse(marker.toBytes()))
        assertNull(WearNote.parse(marker.copy(position = null).toBytes()))
        assertNull(WearNote.parse(marker.copy(position = TrackPoint(147.0, 16.8)).toBytes()))
        assertNull(WearNote.parse(marker.copy(id = "a/b").toBytes()))
        val diary = WearNote("n-2", "fc1", WearNote.Kind.DIARY, "Brand aus", 5L)
        assertEquals(diary, WearNote.parse(diary.toBytes()))
        assertNull(WearNote.parse(diary.copy(text = " ").toBytes()))
    }

    @Test
    fun `reads replies`() {
        val failed = WearReply.failed(WearError.NO_NETWORK, "x")
        assertEquals(failed, WearReply.parse(failed.toBytes()))
        assertEquals(WearReply.PENDING, WearReply.parse(WearReply.PENDING.toBytes()))
        assertNull(WearReply.parse("{}".toByteArray()))
    }
}
