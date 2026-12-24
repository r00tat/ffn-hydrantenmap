package at.ffnd.einsatzkarte.wearlink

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
    NO_DEVICE("noDevice"),
    ALREADY_RECORDING("alreadyRecording"),
    NOT_RECORDING("notRecording"),
    WRITE_FAILED("writeFailed"),

    /** Android allows it only while the app is open on the phone. */
    OPEN_PHONE_APP("openPhoneApp"),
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

data class WearRecording(val mode: RecordingMode, val paused: Boolean)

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
    val recording: WearRecording? = null,
    val radiacode: RadiacodeValues? = null,
    val gas: GasValues? = null,
    val canStart: Set<RecordingMode> = emptySet(),
    val error: WearError? = null,
) {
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
        recording?.let {
            put("recording", JSONObject().put("mode", it.mode.wire).put("paused", it.paused))
        }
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
                recording = json.optJSONObject("recording")?.let { r ->
                    RecordingMode.of(r.text("mode"))?.let { WearRecording(it, r.optBoolean("paused")) }
                },
                radiacode = json.optJSONObject("radiacode")?.let {
                    RadiacodeValues(it.optBoolean("connected"), it.double("doseRate"), it.double("cps"))
                },
                gas = json.optJSONObject("gas")?.let {
                    GasValues(it.optBoolean("connected"), it.optJSONArray("values").strings(), it.text("status"))
                },
                canStart = json.optJSONArray("canStart").strings().mapNotNull(RecordingMode::of).toSet(),
                error = WearError.of(json.text("error")),
            )
        }
    }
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
        private val ID = Regex("[A-Za-z0-9-]{1,64}")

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

private fun parseJson(bytes: ByteArray): JSONObject? =
    runCatching { JSONObject(String(bytes)) }.getOrNull()

private fun JSONObject.text(key: String): String? =
    if (isNull(key)) null else optString(key).ifEmpty { null }

private fun JSONObject.long(key: String): Long? = if (isNull(key)) null else optLong(key)

private fun JSONObject.double(key: String): Double? =
    if (isNull(key)) null else optDouble(key).takeIf(Double::isFinite)

private fun JSONArray?.strings(): List<String> =
    if (this == null) emptyList() else (0 until length()).map { optString(it) }
