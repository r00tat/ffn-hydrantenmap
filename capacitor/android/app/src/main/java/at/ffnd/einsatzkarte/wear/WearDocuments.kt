package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.gpstrack.LineUpdate
import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.wearlink.WearNote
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

    /** Marker or diary entry as `useFirecallItemAdd` in the page would save it. */
    fun note(note: WearNote, creator: String): Map<String, Any> = created(creator, note.createdAt) +
        when (note.kind) {
            WearNote.Kind.MARKER -> mapOf(
                "type" to "marker",
                "name" to note.text.ifEmpty { "Marker" },
                "lat" to note.position!!.lat,
                "lng" to note.position!!.lng,
            )
            WearNote.Kind.DIARY -> mapOf("type" to "diary", "name" to note.text, "art" to "M")
        }

    /** Entry of the audit log for a new item (`auditlog`, docs/audit-log-und-wiederherstellen.md). */
    fun auditEntry(id: String, item: Map<String, Any>, creator: String, nowMs: Long): Map<String, Any> = mapOf(
        "action" to "create",
        "elementType" to item.getValue("type"),
        "elementId" to id,
        "elementName" to item.getValue("name"),
        "newValue" to item,
        "timestamp" to Instant.ofEpochMilli(nowMs).toString(),
        "user" to creator,
    )

    private fun format(ms: Long, zone: ZoneId): String =
        NAME_TIME.format(Instant.ofEpochMilli(ms).atZone(zone))
}
