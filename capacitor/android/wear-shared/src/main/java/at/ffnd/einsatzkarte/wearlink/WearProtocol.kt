package at.ffnd.einsatzkarte.wearlink

import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import kotlin.math.abs
import org.json.JSONArray
import org.json.JSONObject

/**
 * Contract between phone and watch (docs/wear-os.md). Compiled into both apps,
 * see `wear-shared` in their build.gradle.
 *
 * The two apps update independently of each other: unknown fields and values
 * are ignored, and new fields must be optional.
 */
object WearPaths {
    /** Declared in `res/values/wear.xml` of the respective app. */
    const val CAPABILITY_PHONE = "einsatzkarte_phone"
    const val CAPABILITY_WATCH = "einsatzkarte_watch"

    /** Empty request → [WearState]. */
    const val STATE = "/einsatzkarte/state"

    /** [WearCommand.wire] → [WearState] with the result. */
    const val COMMAND = "/einsatzkarte/command"

    /** [PointsBatch] → [PointsReply]. */
    const val POINTS = "/einsatzkarte/points"

    /**
     * Data item with the [WearState] the watch keeps for its warnings, tile and
     * complications. Without measured values, which would be outdated there.
     */
    const val PUSHED_STATE = "/einsatzkarte/pushed-state"

    // The following answer with a WearReply. It may be PENDING; the watch then
    // sends the same request again, and the phone recognizes it by its id.

    /** Action on a team as in `src/common/widgetAction.ts`. */
    const val TRUPP = "/einsatzkarte/trupp"

    /** `{id}` → the state of the teams is read from the server again. */
    const val REFRESH_TEAMS = "/einsatzkarte/refresh-teams"

    /** [WearNote] */
    const val NOTE = "/einsatzkarte/note"

    /** [AssistantRequest] */
    const val ASSISTANT = "/einsatzkarte/assistant"
}

enum class RecordingMode(val wire: String) {
    GPS("gps"),
    RADIACODE("radiacode"),
    GAS("gas");

    companion object {
        fun of(wire: String?): RecordingMode? = entries.find { it.wire == wire }
    }
}

/** A GPS track is missing here: the watch records it itself. */
enum class WearCommand(val wire: String) {
    START_RADIACODE("startRadiacode"),
    START_GAS("startGas"),
    PAUSE("pause"),
    RESUME("resume"),
    STOP("stop");

    companion object {
        fun of(wire: String?): WearCommand? = entries.find { it.wire == wire }
    }
}

enum class WearError(val wire: String) {
    NOT_SIGNED_IN("notSignedIn"),
    NO_FIRECALL("noFirecall"),
    READ_ONLY("readOnly"),

    /** The phone has changed to another firecall in the meantime. */
    OTHER_FIRECALL("otherFirecall"),
    NO_DEVICE("noDevice"),
    ALREADY_RECORDING("alreadyRecording"),
    NOT_RECORDING("notRecording"),
    WRITE_FAILED("writeFailed"),

    /** Android allows it only while the app is open on the phone. */
    OPEN_PHONE_APP("openPhoneApp"),

    /** The phone did not reach the server. */
    NO_NETWORK("noNetwork"),

    /** No permission for it, or the group has switched the module off. */
    NOT_ALLOWED("notAllowed"),
    FAILED("failed");

    companion object {
        /** An error of a newer phone app is still an error. */
        fun of(wire: String?): WearError? =
            if (wire.isNullOrEmpty()) null else entries.find { it.wire == wire } ?: FAILED
    }
}

data class WearFirecall(
    val id: String,
    val name: String,
    val startedAt: Long? = null,
    val endedAt: Long? = null,
)

data class WearRecording(val mode: RecordingMode, val paused: Boolean) {
    internal fun toJson(): JSONObject = JSONObject().put("mode", mode.wire).put("paused", paused)

    internal companion object {
        fun of(json: JSONObject): WearRecording? =
            RecordingMode.of(json.text("mode"))?.let { WearRecording(it, json.optBoolean("paused")) }
    }
}

/** `null` values mean "no measured value" and must never be shown as 0. */
data class RadiacodeValues(
    val connected: Boolean,
    val doseRateUSvH: Double? = null,
    val cps: Double? = null,
)

data class GasValues(
    val connected: Boolean,
    /** Ready to show, one per channel, e.g. "CO 5 ppm". */
    val values: List<String> = emptyList(),
    /** Alarms, errors and channels without a value; `null` if all is well. */
    val status: String? = null,
)

data class WearState(
    val firecall: WearFirecall? = null,
    val canWrite: Boolean = false,
    val signedIn: Boolean = false,
    /** The Radiacode and the gas detector can record at the same time. */
    val recordings: List<WearRecording> = emptyList(),
    val radiacode: RadiacodeValues? = null,
    val gas: GasValues? = null,
    val canStart: Set<RecordingMode> = emptySet(),
    val error: WearError? = null,
    /** State of the breathing apparatus widget as JSON, see [teams]. */
    val atemschutz: String? = null,
) {
    /** The teams of [firecall], `null` if the phone knows none. */
    val teams: AtemschutzWidgetState? by lazy {
        AtemschutzWidgetModel.parse(atemschutz)?.takeIf { it.firecallId == firecall?.id }
    }

    fun toBytes(): ByteArray = JSONObject().apply {
        firecall?.let {
            put(
                "firecall",
                JSONObject().put("id", it.id).put("name", it.name)
                    .putOpt("startedAt", it.startedAt).putOpt("endedAt", it.endedAt),
            )
        }
        put("canWrite", canWrite)
        put("signedIn", signedIn)
        // Older watch apps only know the one.
        recordings.firstOrNull()?.let { put("recording", it.toJson()) }
        put("recordings", JSONArray(recordings.map { it.toJson() }))
        radiacode?.let {
            put(
                "radiacode",
                JSONObject().put("connected", it.connected)
                    .putOpt("doseRate", it.doseRateUSvH?.takeIf(Double::isFinite))
                    .putOpt("cps", it.cps?.takeIf(Double::isFinite)),
            )
        }
        gas?.let {
            put(
                "gas",
                JSONObject().put("connected", it.connected)
                    .put("values", JSONArray(it.values)).putOpt("status", it.status),
            )
        }
        put("canStart", JSONArray(canStart.map { it.wire }))
        putOpt("error", error?.wire)
        putOpt("atemschutz", atemschutz)
    }.toString().toByteArray()

    companion object {
        /** `null` if the answer cannot be read. */
        fun parse(bytes: ByteArray): WearState? = parseJson(bytes)?.let { json ->
            WearState(
                firecall = json.optJSONObject("firecall")?.let { f ->
                    f.text("id")?.let { id ->
                        WearFirecall(id, f.optString("name"), f.long("startedAt"), f.long("endedAt"))
                    }
                },
                canWrite = json.optBoolean("canWrite"),
                signedIn = json.optBoolean("signedIn"),
                recordings = (json.optJSONArray("recordings").objects()
                    ?: listOfNotNull(json.optJSONObject("recording"))).mapNotNull(WearRecording::of),
                radiacode = json.optJSONObject("radiacode")?.let {
                    RadiacodeValues(it.optBoolean("connected"), it.double("doseRate"), it.double("cps"))
                },
                gas = json.optJSONObject("gas")?.let {
                    GasValues(it.optBoolean("connected"), it.optJSONArray("values").strings(), it.text("status"))
                },
                canStart = json.optJSONArray("canStart").strings().mapNotNull(RecordingMode::of).toSet(),
                error = WearError.of(json.text("error")),
                atemschutz = json.text("atemschutz"),
            )
        }
    }
}

/** Answer to an action. [message] is ready to show, [error] is translated by the watch. */
data class WearReply(
    val status: Status,
    val message: String? = null,
    val error: WearError? = null,
) {
    enum class Status(val wire: String) { PENDING("pending"), OK("ok"), FAILED("failed") }

    fun toBytes(): ByteArray = JSONObject().put("status", status.wire)
        .putOpt("message", message).putOpt("error", error?.wire).toString().toByteArray()

    companion object {
        val PENDING = WearReply(Status.PENDING)

        fun ok(message: String? = null) = WearReply(Status.OK, message)

        fun failed(error: WearError, message: String? = null) = WearReply(Status.FAILED, message, error)

        fun parse(bytes: ByteArray): WearReply? = parseJson(bytes)?.let { json ->
            Status.entries.find { it.wire == json.text("status") }
                ?.let { WearReply(it, json.text("message"), WearError.of(json.text("error"))) }
        }
    }
}

/** A marker or a diary entry. [id] becomes the document id, so sending it twice is harmless. */
data class WearNote(
    val id: String,
    val firecallId: String,
    val kind: Kind,
    val text: String,
    val createdAt: Long,
    /** Only and always for a marker. */
    val position: TrackPoint? = null,
) {
    enum class Kind(val wire: String) { MARKER("marker"), DIARY("diary") }

    fun toBytes(): ByteArray = JSONObject()
        .put("id", id).put("firecallId", firecallId).put("kind", kind.wire)
        .put("text", text).put("createdAt", createdAt)
        .putOpt("lat", position?.lat).putOpt("lng", position?.lng)
        .toString().toByteArray()

    companion object {
        fun parse(bytes: ByteArray): WearNote? {
            val json = parseJson(bytes) ?: return null
            val id = json.text("id")?.takeIf(ID::matches) ?: return null
            val firecallId = json.text("firecallId")?.takeIf { '/' !in it } ?: return null
            val kind = Kind.entries.find { it.wire == json.text("kind") } ?: return null
            val text = json.optString("text").trim().take(MAX_TEXT)
            val position = json.position()
            if (if (kind == Kind.MARKER) position == null else text.isEmpty()) return null
            return WearNote(id, firecallId, kind, text, json.long("createdAt") ?: return null, position)
        }
    }
}

/** A spoken sentence for the assistant, with the exchanges before it. */
data class AssistantRequest(
    val id: String,
    val firecallId: String,
    val text: String,
    val position: TrackPoint? = null,
    val history: List<Exchange> = emptyList(),
) {
    data class Exchange(val user: String, val answer: String)

    /** Also the body of `POST /api/wear/assistant`. */
    fun toBytes(): ByteArray = JSONObject()
        .put("id", id).put("firecallId", firecallId).put("text", text.take(MAX_TEXT))
        .putOpt("position", position?.let { JSONObject().put("lat", it.lat).put("lng", it.lng) })
        .put("history", JSONArray(history.map { JSONObject().put("user", it.user.take(MAX_TEXT)).put("answer", it.answer.take(MAX_TEXT)) }))
        .toString().toByteArray()
}

data class TrackPoint(val lat: Double, val lng: Double)

/**
 * Part of a GPS track recorded by the watch. [from] is the index of the first
 * point in the whole track. The phone drops what it already has, so a batch
 * may be sent again when its answer got lost.
 */
data class PointsBatch(
    val trackId: String,
    val firecallId: String,
    val startedAt: Long,
    val from: Int,
    val points: List<TrackPoint>,
) {
    fun toBytes(): ByteArray = JSONObject()
        .put("trackId", trackId)
        .put("firecallId", firecallId)
        .put("startedAt", startedAt)
        .put("from", from)
        .put("points", JSONArray(points.map { JSONArray().put(it.lat).put(it.lng) }))
        .toString().toByteArray()

    companion object {
        fun parse(bytes: ByteArray): PointsBatch? {
            val json = parseJson(bytes) ?: return null
            val trackId = json.text("trackId") ?: return null
            val firecallId = json.text("firecallId") ?: return null
            // Both become parts of a Firestore path, the track also a file name.
            if (!ID.matches(trackId) || '/' in firecallId) return null
            val from = json.optInt("from", -1)
            val list = json.optJSONArray("points") ?: return null
            val points = (0 until list.length()).map { i ->
                val pair = list.optJSONArray(i) ?: return null
                val point = TrackPoint(pair.optDouble(0), pair.optDouble(1))
                if (!point.lat.isFinite() || !point.lng.isFinite()) return null
                point
            }
            if (from < 0) return null
            return PointsBatch(trackId, firecallId, json.optLong("startedAt"), from, points)
        }
    }
}

/** [next] is the index of the first point the phone does not have yet. */
data class PointsReply(val next: Int, val error: WearError? = null) {
    fun toBytes(): ByteArray =
        JSONObject().put("next", next).putOpt("error", error?.wire).toString().toByteArray()

    companion object {
        fun parse(bytes: ByteArray): PointsReply? {
            val json = parseJson(bytes) ?: return null
            val next = json.optInt("next", -1)
            return if (next < 0) null else PointsReply(next, WearError.of(json.text("error")))
        }
    }
}

/** Limit of the server for one text. */
private const val MAX_TEXT = 2000

/** Ids the watch creates. They become parts of a path. */
private val ID = Regex("[A-Za-z0-9-]{1,64}")

private fun JSONObject.position(): TrackPoint? {
    val lat = double("lat") ?: return null
    val lng = double("lng") ?: return null
    return TrackPoint(lat, lng).takeIf { abs(lat) <= 90 && abs(lng) <= 180 }
}

private fun parseJson(bytes: ByteArray): JSONObject? =
    runCatching { JSONObject(String(bytes)) }.getOrNull()

private fun JSONObject.text(key: String): String? =
    if (isNull(key)) null else optString(key).ifEmpty { null }

private fun JSONObject.long(key: String): Long? = if (isNull(key)) null else optLong(key)

private fun JSONObject.double(key: String): Double? =
    if (isNull(key)) null else optDouble(key).takeIf(Double::isFinite)

private fun JSONArray?.objects(): List<JSONObject>? =
    this?.let { array -> (0 until array.length()).mapNotNull(array::optJSONObject) }

private fun JSONArray?.strings(): List<String> =
    if (this == null) emptyList() else (0 until length()).map { optString(it) }
