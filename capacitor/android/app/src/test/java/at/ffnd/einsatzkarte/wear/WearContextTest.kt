package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearNote
import at.ffnd.einsatzkarte.wearlink.WearReply
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WearContextTest {
    private val context = WearContext.parse(
        """{"firestoreDb":"ffndev","creator":"a@b.at","canWrite":true,
            "firecall":{"id":"fc1","name":"B2","startedAt":1000},
            "radiacode":{"deviceLabel":"RC (1)","layer":{"type":"layer","name":"x","gone":null,
              "dataSchema":[{"key":"cps"}]}}}""",
    )!!
    private val situation = WearRules.Situation(
        signedIn = true, context = context, recording = emptySet(),
        radiacodeConnected = true, gasConnected = true,
    )
    private val vienna = ZoneId.of("Europe/Vienna")

    @Test
    fun `reads the context of the page`() {
        assertEquals("fc1", context.firecall.id)
        assertEquals(1000L, context.firecall.startedAt)
        assertNull(context.firecall.endedAt)
        assertEquals(
            mapOf("type" to "layer", "name" to "x", "dataSchema" to listOf(mapOf("key" to "cps"))),
            context.radiacode!!.layer,
        )
        assertNull(WearContext.parse("""{"firecall":{}}"""))
        assertNull(WearContext.parse("nope"))
    }

    @Test
    fun `offers what can be started`() {
        // The page never sent a layer for the gas detector.
        assertEquals(setOf(RecordingMode.GPS, RecordingMode.RADIACODE), WearRules.canStart(situation))
        assertEquals(setOf(RecordingMode.GPS), WearRules.canStart(situation.copy(radiacodeConnected = false)))
    }

    @Test
    fun `names the reason why nothing starts`() {
        fun error(s: WearRules.Situation) = WearRules.startError(RecordingMode.GPS, s)
        assertEquals(WearError.NO_FIRECALL, error(situation.copy(context = null)))
        assertEquals(WearError.NOT_SIGNED_IN, error(situation.copy(signedIn = false)))
        assertEquals(WearError.READ_ONLY, error(situation.copy(context = context.copy(canWrite = false))))
        assertEquals(WearError.ALREADY_RECORDING, error(situation.copy(recording = setOf(RecordingMode.RADIACODE))))
        assertEquals(WearError.NO_DEVICE, WearRules.startError(RecordingMode.GAS, situation))
    }

    @Test
    fun `lets the two measuring devices record side by side`() {
        val both = situation.copy(context = context.copy(gas = context.radiacode))
        fun startable(vararg recording: RecordingMode) = WearRules.canStart(both.copy(recording = recording.toSet()))
        assertEquals(setOf(RecordingMode.GAS), startable(RecordingMode.RADIACODE))
        assertEquals(setOf(RecordingMode.RADIACODE), startable(RecordingMode.GAS))
        assertEquals(emptySet<RecordingMode>(), startable(RecordingMode.RADIACODE, RecordingMode.GAS))
        assertEquals(emptySet<RecordingMode>(), startable(RecordingMode.GPS))
    }

    @Test
    fun `builds the documents the page would write`() {
        val nowMs = 1_798_110_000_000L // 2026-12-24T11:00:00Z
        val layer = WearDocuments.layer(context.radiacode!!, "a@b.at", nowMs, vienna)
        assertEquals("Messung 24.12.2026 12:00:00", layer["name"])
        assertEquals("a@b.at", layer["creator"])
        assertEquals("2026-12-24T11:00:00Z", layer["datum"])
        assertEquals("layer", layer["type"])

        val points = listOf(LatLng(47.0, 16.0), LatLng(47.0, 16.001))
        val line = WearDocuments.trackBase(points[0], nowMs, "#ffffff", "a@b.at", vienna) +
            WearDocuments.trackPositions(points)
        assertEquals("line", line["type"])
        assertEquals("[[47.0,16.0],[47.0,16.001]]", line["positions"])
        assertEquals(16.001, line["destLng"])
        assertEquals(75.8, line["distance"] as Double, 1.0)
    }

    @Test
    fun `builds a marker and a diary entry with their audit log`() {
        val note = WearNote(
            "n1", "fc1", WearNote.Kind.MARKER, "Sammelstelle", 1_798_110_000_000L, TrackPoint(47.9, 16.8),
        )
        val marker = WearDocuments.note(note, "a@b.at")
        assertEquals("marker", marker["type"])
        assertEquals(47.9, marker["lat"])
        assertEquals("Marker", WearDocuments.note(note.copy(text = ""), "a@b.at")["name"])
        val diary = WearDocuments.note(note.copy(kind = WearNote.Kind.DIARY, position = null), "a@b.at")
        assertEquals("diary", diary["type"])
        assertEquals("2026-12-24T11:00:00Z", diary["datum"])
        val audit = WearDocuments.auditEntry("n1", marker, "a@b.at", note.createdAt)
        assertEquals("Sammelstelle", audit["elementName"])
        assertEquals("a@b.at", audit["user"])
    }

    @Test
    fun `translates the answers of the server`() {
        assertEquals(WearReply.ok("Erledigt."), WearServer.reply(200, """{"message":"Erledigt."}"""))
        assertEquals(WearReply.failed(WearError.FAILED, "Status"), WearServer.reply(409, """{"error":"Status"}"""))
        assertEquals(WearReply.failed(WearError.NOT_ALLOWED), WearServer.reply(403, null))
        assertEquals(WearReply.failed(WearError.FAILED), WearServer.reply(502, "<html>"))
    }
}
