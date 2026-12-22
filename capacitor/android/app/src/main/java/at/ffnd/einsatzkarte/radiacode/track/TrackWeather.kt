package at.ffnd.einsatzkarte.radiacode.track

/**
 * Weather fields for the measuring points of both recorders. The web page loads
 * them (`useStationWeather.ts`); when it sleeps in the background, the last
 * ones apply until they expire.
 */
object TrackWeather {
    private data class Entry(val fields: Map<String, Any>, val expiresAtMs: Long)

    @Volatile private var entry: Entry? = null

    fun set(fields: Map<String, Any>, expiresAtMs: Long) {
        entry = Entry(fields, expiresAtMs)
    }

    fun fields(nowMs: Long = System.currentTimeMillis()): Map<String, Any> =
        entry?.takeIf { nowMs <= it.expiresAtMs }?.fields.orEmpty()
}
