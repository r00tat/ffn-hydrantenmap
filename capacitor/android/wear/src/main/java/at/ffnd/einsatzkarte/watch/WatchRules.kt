package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearState
import java.util.Locale

/**
 * What remains true without the phone: the firecall and the right to record a
 * track. Measured values would look current, so they go.
 */
fun WearState.offline(): WearState = copy(
    recordings = emptyList(),
    radiacode = null,
    gas = null,
    canStart = if (canWrite && firecall != null) setOf(RecordingMode.GPS) else emptySet(),
)

/** The phone decides what may run next to its recordings; a track of the watch runs alone. */
fun startable(phone: WearState?, watchTrack: WatchTrack?): Set<RecordingMode> =
    if (phone == null || watchTrack != null) emptySet() else phone.canStart

/** "1:05" for the hours and minutes since the alarm, `null` for an implausible time. */
fun elapsedText(startedAt: Long?, nowMs: Long): String? {
    if (startedAt == null || nowMs < startedAt) return null
    val minutes = (nowMs - startedAt) / 60_000
    // A forgotten firecall of last week would only show a meaningless number.
    if (minutes >= 24 * 60) return null
    return String.format(Locale.ROOT, "%d:%02d", minutes / 60, minutes % 60)
}
