package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import java.io.File

/**
 * GPS tracks on the watch until the phone has them. Every point goes to disk
 * at once, so neither a dead battery nor a lost connection costs any.
 *
 * `<id>.csv`: first line `startedAt,firecallId`, then one point per line.
 * `<id>.ack`: number of points the phone has confirmed.
 */
class TrackFiles(private val dir: File) {

    @Synchronized
    fun create(id: String, firecallId: String, startedAt: Long) {
        dir.mkdirs()
        track(id).writeText("$startedAt,$firecallId\n")
    }

    @Synchronized
    fun add(id: String, point: TrackPoint) = track(id).appendText("${point.lat},${point.lng}\n")

    fun ids(): List<String> =
        dir.listFiles().orEmpty().filter { it.extension == "csv" }
            .sortedBy { it.lastModified() }.map { it.nameWithoutExtension }

    /** The next points to send, `null` if the phone has them all. */
    @Synchronized
    fun nextBatch(id: String): PointsBatch? {
        val lines = lines(id)
        val header = lines.firstOrNull()?.split(',', limit = 2)?.takeIf { it.size == 2 } ?: return null
        val from = acknowledged(id)
        val points = lines.drop(1 + from).take(BATCH_SIZE).map {
            val (lat, lng) = it.split(',')
            TrackPoint(lat.toDouble(), lng.toDouble())
        }
        if (points.isEmpty()) return null
        return PointsBatch(id, header[1], header[0].toLong(), from, points)
    }

    /** @param next may be lower than before if the phone lost its data. */
    @Synchronized
    fun acknowledge(id: String, next: Int) = ack(id).writeText(next.toString())

    @Synchronized
    fun pending(): Int = ids().sumOf { pending(it) }

    /** Only for a track that is no longer recorded. */
    @Synchronized
    fun deleteIfSent(id: String) {
        if (pending(id) > 0) return
        track(id).delete()
        ack(id).delete()
    }

    private fun pending(id: String) = (lines(id).size - 1 - acknowledged(id)).coerceAtLeast(0)

    /** Without a last line that was cut off when the watch went out. */
    private fun lines(id: String): List<String> {
        val file = track(id)
        return if (file.exists()) file.readText().split('\n').dropLast(1) else emptyList()
    }

    private fun acknowledged(id: String): Int =
        ack(id).takeIf { it.exists() }?.readText()?.toIntOrNull() ?: 0

    private fun track(id: String) = File(dir, "$id.csv")
    private fun ack(id: String) = File(dir, "$id.ack")

    companion object {
        /** Keeps a message far below the limit of 100 KB. */
        const val BATCH_SIZE = 200
    }
}
