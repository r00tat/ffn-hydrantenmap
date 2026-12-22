package at.ffnd.einsatzkarte.gasdetector

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GasChannelStateTest {
    private fun info(unit: String) = GasProtocol.ChannelInfo(1, "ch4", "", unit)
    private fun value(v: Double) = GasProtocol.Value(v, 0)

    @Test
    fun ignoresValuesUntilTheChangedUnitIsKnown() {
        val channel = GasChannelState(info("%UEG"))
        channel.setValue(value(90.0), 1)
        channel.infoChanged()
        channel.setValue(value(5.0), 2)
        assertNull(channel.data.value)

        channel.infoLoaded(info("Vol%"), value(5.0), 3)
        assertEquals("Vol%", channel.data.unit)
        assertEquals(5.0, channel.data.value!!, 0.0)
        channel.setValue(value(6.0), 4)
        assertEquals(6.0, channel.data.value!!, 0.0)
    }

    @Test
    fun waitsForTheLastOfSeveralChanges() {
        val channel = GasChannelState(info("%UEG"))
        channel.infoChanged()
        channel.infoChanged()
        channel.infoLoaded(info("Vol%"), value(5.0), 1)
        assertNull(channel.data.value)
        channel.infoLoaded(info("%UEG"), value(80.0), 2)
        assertEquals("%UEG", channel.data.unit)
        assertEquals(80.0, channel.data.value!!, 0.0)
    }
}
