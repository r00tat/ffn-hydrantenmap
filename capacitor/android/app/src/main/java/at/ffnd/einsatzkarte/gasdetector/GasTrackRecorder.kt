package at.ffnd.einsatzkarte.gasdetector

import at.ffnd.einsatzkarte.radiacode.track.Haversine
import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.radiacode.track.SampleGate
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig

fun interface GasMarkerWriter {
    fun write(config: TrackConfig, reading: GasReading, position: LatLng)
}

/** Decides which readings become measuring points, like `useGasPointRecorder.ts`. */
class GasTrackRecorder(
    val config: TrackConfig,
    private val writer: GasMarkerWriter,
    private val nowMs: () -> Long = System::currentTimeMillis,
) {
    private data class Last(val position: LatLng, val time: Long, val status: String)

    private var last: Last? = null

    /** Nothing is written while paused, not even an alarm. */
    @get:Synchronized @set:Synchronized
    var paused = false

    @Synchronized
    fun onReading(reading: GasReading, position: LatLng?) {
        if (paused || position == null) return
        val now = nowMs()
        val current = reading.withoutStaleValues(now)
        val status = current.statusText()
        last?.let { prev ->
            val elapsed = now - prev.time
            // An alarm that starts or ends must not wait for the next interval.
            val statusChanged = status != prev.status && elapsed >= MIN_INTERVAL_MS
            val distance = Haversine.distanceMeters(
                prev.position.lat, prev.position.lng, position.lat, position.lng,
            )
            val due = SampleGate.shouldSample(distance, elapsed / 1000.0, null, config.sampleRate)
            if (!statusChanged && !due) return
        }
        last = Last(position, now, status)
        writer.write(config, current, position)
    }

    private companion object {
        const val MIN_INTERVAL_MS = 1_000L
    }
}
