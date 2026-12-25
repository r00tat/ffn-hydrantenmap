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
 * One view of the recording, whichever service runs it. Used by the page
 * ([RecordingPlugin]) and by the watch. Changes only on the main thread.
 */
object RecordingControl {
    private var reported: RecordingState? = null

    fun state(): RecordingState? {
        RadiacodeForegroundService.getInstance()?.recordingState()?.let { return it }
        return GasDetectorService.instance?.recordingState()
    }

    /** @return `false` if nothing is recorded. */
    fun setPaused(paused: Boolean): Boolean {
        val current = state() ?: return false
        if (current.mode == RecordingMode.GAS) GasDetectorService.instance?.setRecordingPaused(paused)
        else RadiacodeForegroundService.getInstance()?.setRecordingPaused(paused)
        return true
    }

    /** @return `false` if nothing is recorded. */
    fun stop(): Boolean {
        val current = state() ?: return false
        if (current.mode == RecordingMode.GAS) GasDetectorService.instance?.stopTrack()
        else RadiacodeForegroundService.getInstance()?.stopRecordings()
        return true
    }

    /** The services call this after everything that may have changed the recording. */
    fun changed() {
        val current = state()
        if (current == reported) return
        reported = current
        RecordingPlugin.emit(current)
    }
}
