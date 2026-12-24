package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.radiacode.track.Haversine
import at.ffnd.einsatzkarte.radiacode.track.SampleGate
import at.ffnd.einsatzkarte.radiacode.track.SampleRate
import at.ffnd.einsatzkarte.wearlink.TrackPoint

/** Decides which fixes become points, with the same sampling rule as the phone. */
class PointFilter {
    private var last: TrackPoint? = null
    private var lastMs = 0L

    /** @param accuracyM `null` if unknown */
    fun accept(point: TrackPoint, accuracyM: Float?, nowMs: Long): Boolean {
        // The first fixes of a watch can be hundreds of metres off.
        if (accuracyM != null && accuracyM > MAX_ACCURACY_M) return false
        val previous = last
        if (previous != null) {
            val distance = Haversine.distanceMeters(previous.lat, previous.lng, point.lat, point.lng)
            if (!SampleGate.shouldSample(distance, (nowMs - lastMs) / 1000.0, null, SampleRate.Normal)) return false
        }
        last = point
        lastMs = nowMs
        return true
    }

    private companion object {
        const val MAX_ACCURACY_M = 50f
    }
}
