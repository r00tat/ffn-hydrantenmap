package at.ffnd.einsatzkarte.recording

import at.ffnd.einsatzkarte.RadiacodeForegroundService
import at.ffnd.einsatzkarte.gasdetector.GasDetectorService
import at.ffnd.einsatzkarte.wearlink.RecordingMode

data class RecordingState(
    val mode: RecordingMode,
    val paused: Boolean,
    val firecallId: String,
    /** `null` for a GPS track, which is a line and has no layer. */
    val layerId: String?,
)

/**
 * One view of the recordings, whichever service runs them: the Radiacode and
 * the gas detector can record at the same time. Used by the page
 * ([RecordingPlugin]) and by the watch. Changes only on the main thread.
 */
object RecordingControl {
    private var reported = emptyList<RecordingState>()

    fun states(): List<RecordingState> =
        RadiacodeForegroundService.getInstance()?.recordingStates().orEmpty() +
            listOfNotNull(GasDetectorService.instance?.recordingState())

    /** Applies to all recordings. @return `false` if nothing is recorded. */
    fun setPaused(paused: Boolean): Boolean {
        val current = states()
        if (current.any { it.mode == RecordingMode.GAS }) GasDetectorService.instance?.setRecordingPaused(paused)
        if (current.any { it.mode != RecordingMode.GAS }) {
            RadiacodeForegroundService.getInstance()?.setRecordingPaused(paused)
        }
        return current.isNotEmpty()
    }

    /** Ends all recordings. @return `false` if nothing is recorded. */
    fun stop(): Boolean {
        val current = states()
        current.forEach { stop(it.mode) }
        return current.isNotEmpty()
    }

    /** Ends only this recording, another device keeps recording. */
    fun stop(mode: RecordingMode) {
        if (mode == RecordingMode.GAS) GasDetectorService.instance?.stopTrack()
        else RadiacodeForegroundService.getInstance()?.stopRecordings()
    }

    /** The services call this after everything that may have changed a recording. */
    fun changed() {
        val current = states()
        if (current == reported) return
        reported = current
        RecordingPlugin.emit(current)
    }
}
