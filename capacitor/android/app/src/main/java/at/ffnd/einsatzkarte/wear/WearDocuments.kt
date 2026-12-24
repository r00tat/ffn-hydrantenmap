package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.gpstrack.LineUpdate
import at.ffnd.einsatzkarte.radiacode.track.LatLng
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Documents the phone writes for the watch, with the fields the page would write. */
object WearDocuments {
    private val NAME_TIME = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss")

    private fun created(creator: String, nowMs: Long): Map<String, Any> {
        val iso = Instant.ofEpochMilli(nowMs).toString()
        return mapOf("datum" to iso, "created" to iso, "creator" to creator, "zIndex" to nowMs)
    }

    fun layer(device: WearContext.Device, creator: String, nowMs: Long, zone: ZoneId): Map<String, Any> =
        device.layer + created(creator, nowMs) + ("name" to "Messung ${format(nowMs, zone)}")

    /** Fields of the line that change with every batch. */
    fun trackPositions(points: List<LatLng>): Map<String, Any> {
        val line = LineUpdate.compute(null, points)
        return mapOf(
            "positions" to line.positionsJson,
            "destLat" to line.destLat,
            "destLng" to line.destLng,
            "distance" to line.distance,
        )
    }

    /** Fields of the line that the first batch sets and the user may change afterwards. */
    fun trackBase(
        start: LatLng,
        startedAtMs: Long,
        color: String,
        creator: String,
        zone: ZoneId,
    ): Map<String, Any> = created(creator, startedAtMs) + mapOf(
        "type" to "line",
        "name" to "Track ${format(startedAtMs, zone)} (Uhr)",
        "lat" to start.lat,
        "lng" to start.lng,
        "color" to color,
    )

    private fun format(ms: Long, zone: ZoneId): String =
        NAME_TIME.format(Instant.ofEpochMilli(ms).atZone(zone))
}
