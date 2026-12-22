package at.ffnd.einsatzkarte.gasdetector

import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.radiacode.track.SampleRate
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Same cases as `gasdetector/protocol.test.ts` and `reading.test.ts`. */
class GasReadingTest {
    private fun bytes(hex: String) = hex.split("-").map { it.toInt(16).toByte() }.toByteArray()

    private fun channel(
        id: Long = 0, gas: String = "CO", unit: String = "ppm", value: Double? = 5.0,
        decimals: Int = 0, state: Int = 0, updatedAt: Long = T,
    ) = GasChannel(id, gas, "", unit, value, decimals, state, updatedAt)

    private val o2 = channel(id = 2, gas = "O2", unit = "Vol%", value = 20.9, decimals = 1)

    private fun reading(vararg channels: GasChannel) = GasReading(T, channels.toList())

    @Test
    fun decodesValues() {
        assertEquals(GasProtocol.Value(20.9, 1), GasProtocol.parseValue(bytes("D1-00-00-FF")))
        assertEquals(GasProtocol.Value(0.0, 1), GasProtocol.parseValue(bytes("00-00-00-FF")))
        assertEquals(GasProtocol.Value(123000.0, 0), GasProtocol.parseValue(bytes("7B-00-00-03")))
        assertEquals(GasProtocol.Value(-1.0, 0), GasProtocol.parseValue(bytes("FF-FF-FF-00")))
    }

    @Test
    fun invalidMarkerIsNeverANumber() {
        assertNull(GasProtocol.parseValue(bytes("FF-FF-7F-7F")).value)
    }

    @Test
    fun decodesChannelInfo() {
        assertEquals(
            GasProtocol.ChannelInfo(0, "ch4", "74-82-8", "%UEG"),
            GasProtocol.parseChannelInfo(
                bytes("00-00-00-00-63-68-34-00-37-34-2D-38-32-2D-38-00-25-55-45-47-00"),
            ),
        )
        assertEquals(
            GasProtocol.ChannelInfo(4, "H2S", "7783-06-4", "ppm"),
            GasProtocol.parseChannelInfo(
                bytes("04-00-00-00-48-32-53-00-37-37-38-33-2D-30-36-2D-34-00-70-70-6D"),
            ),
        )
    }

    @Test
    fun fieldKeysMatchTheWebApp() {
        val keys = reading(
            channel(), channel(id = 1, gas = "ch4", unit = "%LEL"), o2,
            channel(id = 7), channel(id = 3, gas = ""),
        ).fieldKeys()
        assertEquals(listOf("co_ppm", "ch4_ueg", "o2_vol", "co_ppm_7", "ch3_ppm"), keys)
    }

    @Test
    fun statusTextMatchesTheWebApp() {
        assertEquals("OK", reading(channel(), o2).statusText())
        assertEquals(
            "CO: A1 + A2, CH4: Kanalfehler + kein Messwert",
            reading(
                channel(state = 0x000a),
                channel(id = 1, gas = "ch4", unit = "%UEG", value = null, state = 0x0100),
            ).statusText(),
        )
        assertEquals("Gerätefehler", reading(o2).copy(deviceState = 1).statusText())
    }

    @Test
    fun invalidAndStaleValuesAreLeftOut() {
        val r = reading(channel(updatedAt = T - 16_000), o2).withoutStaleValues(T)
        assertEquals("O2 20.9 Vol%", r.valuesText())
        assertEquals(
            mapOf("o2_vol" to 20.9, "status" to "CO: kein Messwert", "device" to "X-am"),
            r.fieldData("X-am"),
        )
    }

    @Test
    fun recorderWaitsForTheIntervalButNotForAlarms() {
        var now = T
        val written = mutableListOf<String>()
        val recorder = GasTrackRecorder(
            TrackConfig("fc", "layer", SampleRate.Normal, "X-am", "", ""),
            { _, r, _ -> written += r.statusText() },
            { now },
        )
        val here = LatLng(47.9, 16.8)
        fun send(state: Int = 0) = recorder.onReading(reading(channel(state = state, updatedAt = now)), here)

        recorder.onReading(reading(channel()), null)
        assertEquals(0, written.size)
        send()
        now += 3_000
        send()
        assertEquals(listOf("OK"), written)
        now += 1_000
        send(state = 2)
        assertEquals(listOf("OK", "CO: A1"), written)
        now += 15_000
        send(state = 2)
        assertEquals(3, written.size)
    }

    private companion object {
        const val T = 1_000_000L
    }
}
