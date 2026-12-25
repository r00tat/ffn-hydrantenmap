package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.wearlink.PointsBatch
import java.io.File

/**
 * GPS tracks of the watch as received so far, one file per track. The file is
 * the source for the line in Firestore: reading that line back would block for
 * seconds without network, and the watch waits for the answer.
 */
class WatchTrackStore(private val dir: File) {
    /**
     * @param points the whole track, empty if the batch brought nothing new
     * @param next index of the first point that is still missing
     */
    data class Result(val points: List<LatLng>, val isNew: Boolean, val next: Int)

    @Synchronized
    fun append(batch: PointsBatch, nowMs: Long): Result {
        val file = File(dir, "${batch.trackId}.csv")
        val stored = if (file.exists()) read(file) else emptyList()
        val added = batch.points.drop((stored.size - batch.from).coerceAtLeast(0))
        // After a gap (this phone lost its data) the watch sends again from `next`.
        if (batch.from > stored.size || added.isEmpty()) return Result(emptyList(), false, stored.size)
        if (stored.isEmpty()) {
            dir.mkdirs()
            dir.listFiles()?.filter { nowMs - it.lastModified() > KEEP_MS }?.forEach { it.delete() }
        }
        val points = stored + added.map { LatLng(it.lat, it.lng) }
        // Rewritten as a whole: a half-written line of an earlier crash must
        // not merge with the next one.
        val temp = File(dir, "${batch.trackId}.tmp")
        temp.writeText(points.joinToString("") { "${it.lat},${it.lng}\n" })
        check(temp.renameTo(file)) { "cannot store track ${batch.trackId}" }
        return Result(points, stored.isEmpty(), points.size)
    }

    private fun read(file: File): List<LatLng> = file.readLines().map {
        val (lat, lng) = it.split(',')
        LatLng(lat.toDouble(), lng.toDouble())
    }

    private companion object {
        /** Long enough for a watch that finds its phone again only days later. */
        const val KEEP_MS = 14 * 24 * 60 * 60 * 1000L
    }
}
