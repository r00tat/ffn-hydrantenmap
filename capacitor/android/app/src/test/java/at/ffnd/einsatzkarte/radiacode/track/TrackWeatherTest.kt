package at.ffnd.einsatzkarte.radiacode.track

import org.junit.Assert.assertEquals
import org.junit.Test

class TrackWeatherTest {
    @Test
    fun fieldsExpire() {
        TrackWeather.set(mapOf("wetter_wind" to 3.0), expiresAtMs = 1_000)
        assertEquals(mapOf("wetter_wind" to 3.0), TrackWeather.fields(nowMs = 1_000))
        assertEquals(emptyMap<String, Any>(), TrackWeather.fields(nowMs = 1_001))
    }
}
