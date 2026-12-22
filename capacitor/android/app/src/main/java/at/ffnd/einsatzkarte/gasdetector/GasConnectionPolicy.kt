package at.ffnd.einsatzkarte.gasdetector

/**
 * Decides for [GasDetectorService] when to retry, when to give up and what
 * has to run meanwhile. Without Android classes, so that it can be tested.
 */
internal class GasConnectionPolicy(private val nowMs: () -> Long) {
    /** A reading has arrived and the link has not been lost since. */
    var connected = false
        private set
    var recording = false
        private set

    /** Whether the current device has delivered a reading since [connecting]. */
    private var everConnected = false
    private var startedAt = 0L
    private var attempt = 0

    /** Only while values arrive or are recorded, not while merely searching. */
    val needsWakeLock: Boolean get() = connected || recording
    val needsLocation: Boolean get() = recording

    fun connecting() {
        connected = false
        everConnected = false
        attempt = 0
        startedAt = nowMs()
    }

    fun connected() {
        connected = true
        everConnected = true
        attempt = 0
    }

    fun recording(active: Boolean) {
        recording = active
    }

    /** Delay until the next attempt, `null` to give up. */
    fun lost(): Long? {
        connected = false
        // Typically auto-connect without the device nearby.
        if (!everConnected && !recording && nowMs() - startedAt >= FIRST_CONNECT_TIMEOUT_MS) return null
        return BACKOFF_MS[attempt++.coerceAtMost(BACKOFF_MS.size - 1)]
    }

    /** A device that has worked before has the licence, so it is worth a retry. */
    fun retriesWithoutChannels(): Boolean = everConnected

    fun stopped() {
        connected = false
        recording = false
    }

    companion object {
        const val FIRST_CONNECT_TIMEOUT_MS = 5 * 60_000L
        private val BACKOFF_MS = longArrayOf(1_500L, 5_000L, 15_000L, 30_000L)
    }
}
