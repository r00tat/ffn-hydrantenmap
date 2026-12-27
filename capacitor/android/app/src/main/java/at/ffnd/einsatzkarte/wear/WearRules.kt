package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearError

/** When a recording may be started from the watch. Free of Android for the tests. */
object WearRules {
    data class Situation(
        val signedIn: Boolean,
        val context: WearContext?,
        val recording: Set<RecordingMode>,
        val radiacodeConnected: Boolean,
        val gasConnected: Boolean,
    )

    /** `null` if [mode] may start. */
    fun startError(mode: RecordingMode, s: Situation): WearError? = when {
        s.context == null -> WearError.NO_FIRECALL
        !s.signedIn -> WearError.NOT_SIGNED_IN
        !s.context.canWrite -> WearError.READ_ONLY
        !isFree(mode, s.recording) -> WearError.ALREADY_RECORDING
        mode == RecordingMode.RADIACODE && !(s.radiacodeConnected && s.context.radiacode != null) -> WearError.NO_DEVICE
        mode == RecordingMode.GAS && !(s.gasConnected && s.context.gas != null) -> WearError.NO_DEVICE
        else -> null
    }

    /** The two measuring devices record side by side, a GPS track only alone. */
    private fun isFree(mode: RecordingMode, recording: Set<RecordingMode>): Boolean =
        if (mode == RecordingMode.GPS) recording.isEmpty()
        else mode !in recording && RecordingMode.GPS !in recording

    fun canStart(s: Situation): Set<RecordingMode> =
        RecordingMode.entries.filter { startError(it, s) == null }.toSet()
}
