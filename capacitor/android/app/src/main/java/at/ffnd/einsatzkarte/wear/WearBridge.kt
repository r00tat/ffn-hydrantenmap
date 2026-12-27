package at.ffnd.einsatzkarte.wear

import android.content.Context
import android.util.Log
import at.ffnd.einsatzkarte.RadiacodeForegroundService
import at.ffnd.einsatzkarte.gasdetector.GasDetectorService
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetProvider
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetStore
import at.ffnd.einsatzkarte.homescreen.HomeScreenPlugin
import at.ffnd.einsatzkarte.homescreen.WidgetActionBus
import at.ffnd.einsatzkarte.radiacode.track.SampleRate
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import at.ffnd.einsatzkarte.recording.RecordingControl
import at.ffnd.einsatzkarte.wearlink.GasValues
import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.PointsReply
import at.ffnd.einsatzkarte.wearlink.RadiacodeValues
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearNote
import at.ffnd.einsatzkarte.wearlink.WearRecording
import at.ffnd.einsatzkarte.wearlink.WearReply
import at.ffnd.einsatzkarte.wearlink.WearState
import com.getcapacitor.JSObject
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.CollectionReference
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import java.io.File
import java.time.ZoneId
import kotlin.random.Random
import org.json.JSONObject

/**
 * Answers the watch (docs/wear-os.md). Works without the page, which may sleep
 * or not exist: everything comes from the services and the stored context.
 */
class WearBridge(private val appContext: Context) {
    private val contexts = WearContextStore(appContext)
    private val tracks = WatchTrackStore(File(appContext.filesDir, "watch-tracks"))

    /** Main thread. */
    fun state(error: WearError? = null): WearState {
        val now = System.currentTimeMillis()
        val radiacode = RadiacodeForegroundService.getInstance()
        val gas = GasDetectorService.instance
        val context = contexts.load()
        val situation = situation(context)
        val measurement = radiacode?.currentMeasurement(now)
        val reading = gas?.reading?.withoutStaleValues(now)
        return WearState(
            firecall = context?.firecall,
            canWrite = context?.canWrite == true,
            signedIn = situation.signedIn,
            recordings = RecordingControl.states().map { WearRecording(it.mode, it.paused) },
            radiacode = if (radiacode?.getDeviceAddress() == null) null else RadiacodeValues(
                connected = radiacode.isDeviceConnected(),
                doseRateUSvH = measurement?.dosisleistungUSvH,
                cps = measurement?.cps,
            ),
            gas = if (gas?.deviceAddress == null) null else GasValues(
                connected = situation.gasConnected,
                values = reading?.channels.orEmpty().mapNotNull { it.valueText() },
                status = reading?.statusText()?.takeIf { it != "OK" },
            ),
            canStart = WearRules.canStart(situation),
            error = error ?: WearError.WRITE_FAILED.takeIf { writeFailed },
            atemschutz = if (context == null) null else AtemschutzWidgetStore(appContext).loadJson(context.firecall.id),
        )
    }

    /** Main thread, like every change of the recording. */
    fun execute(command: WearCommand): WearState = state(
        when (command) {
            WearCommand.START_RADIACODE -> startDevice(RecordingMode.RADIACODE)
            WearCommand.START_GAS -> startDevice(RecordingMode.GAS)
            WearCommand.PAUSE -> notRecordingUnless(RecordingControl.setPaused(true))
            WearCommand.RESUME -> notRecordingUnless(RecordingControl.setPaused(false))
            WearCommand.STOP -> notRecordingUnless(RecordingControl.stop())
        },
    )

    private fun notRecordingUnless(done: Boolean) = if (done) null else WearError.NOT_RECORDING

    private fun situation(context: WearContext?) = WearRules.Situation(
        signedIn = FirebaseAuth.getInstance().currentUser != null,
        context = context,
        recording = RecordingControl.states().map { it.mode }.toSet(),
        radiacodeConnected = RadiacodeForegroundService.getInstance()?.isDeviceConnected() == true,
        gasConnected = GasDetectorService.instance?.state == GasDetectorService.State.CONNECTED,
    )

    private fun startDevice(mode: RecordingMode): WearError? {
        val context = contexts.load() ?: return WearError.NO_FIRECALL
        WearRules.startError(mode, situation(context))?.let { return it }
        val device = (if (mode == RecordingMode.GAS) context.gas else context.radiacode)
            ?: return WearError.NO_DEVICE
        val layer = collection(context, context.firecall.id, "layer").document()
        val config = TrackConfig(
            firecallId = context.firecall.id,
            layerId = layer.id,
            sampleRate = SampleRate.Normal,
            deviceLabel = device.deviceLabel,
            creator = context.creator,
            firestoreDb = context.firestoreDb,
        )
        try {
            if (mode == RecordingMode.GAS) GasDetectorService.instance?.startTrack(config)
            else RadiacodeForegroundService.getInstance()?.startRadiacodeTrack(config)
        } catch (e: RuntimeException) {
            // The gas detector only now needs the location, which Android can
            // refuse to a service while the app is in the background.
            Log.w(TAG, "starting $mode from the watch failed", e)
            RecordingControl.stop(mode)
            return WearError.OPEN_PHONE_APP
        }
        layer.set(WearDocuments.layer(device, context.creator, System.currentTimeMillis(), ZoneId.systemDefault()))
            .addOnFailureListener { Log.w(TAG, "creating the layer failed", it) }
        return null
    }

    /** Any thread. Reads and writes a file, so not the main thread. */
    fun addPoints(batch: PointsBatch): PointsReply {
        // Without them the watch keeps its points and tries again later.
        val context = contexts.load() ?: return PointsReply(batch.from, WearError.NO_FIRECALL)
        if (FirebaseAuth.getInstance().currentUser == null) return PointsReply(batch.from, WearError.NOT_SIGNED_IN)
        val result = tracks.append(batch, System.currentTimeMillis())
        if (result.points.isNotEmpty()) writeTrack(context, batch, result)
        return PointsReply(result.next)
    }

    private fun writeTrack(context: WearContext, batch: PointsBatch, result: WatchTrackStore.Result) {
        var data = WearDocuments.trackPositions(result.points)
        if (result.isNew) {
            data = data + WearDocuments.trackBase(
                start = result.points.first(),
                startedAtMs = batch.startedAt,
                color = "#%06x".format(Random.nextInt(0x1000000)),
                creator = context.creator,
                zone = ZoneId.systemDefault(),
            )
        }
        // Firestore has stored the write locally when set() returns; the task
        // only ends with the answer of the server, which needs network.
        collection(context, batch.firecallId, "item").document(batch.trackId)
            .set(data, SetOptions.merge())
            .addOnSuccessListener { writeFailed = false }
            .addOnFailureListener {
                Log.w(TAG, "writing the track of the watch failed", it)
                writeFailed = true
            }
    }

    /** A marker or diary entry. Works without network, like the tracks. */
    fun addNote(note: WearNote): WearReply {
        val context = contexts.load() ?: return WearReply.failed(WearError.NO_FIRECALL)
        if (FirebaseAuth.getInstance().currentUser == null) return WearReply.failed(WearError.NOT_SIGNED_IN)
        // The watch may still show the previous firecall.
        if (context.firecall.id != note.firecallId) return WearReply.failed(WearError.OTHER_FIRECALL)
        if (!context.canWrite) return WearReply.failed(WearError.READ_ONLY)
        val item = WearDocuments.note(note, context.creator)
        val document = collection(context, note.firecallId, "item").document(note.id)
        document.firestore.batch()
            .set(document, item)
            // Same id: a repeated request adds no second entry.
            .set(
                collection(context, note.firecallId, "auditlog").document(note.id),
                WearDocuments.auditEntry(note.id, item, context.creator, note.createdAt),
            )
            .commit()
            .addOnSuccessListener { writeFailed = false }
            .addOnFailureListener {
                Log.w(TAG, "writing the ${note.kind} of the watch failed", it)
                writeFailed = true
            }
        return WearReply.ok()
    }

    /**
     * Action on a breathing apparatus team. The page carries it out if it is
     * awake, because it also works without network; otherwise the server does.
     */
    fun runTruppAction(request: JSONObject, done: (WearReply) -> Unit) {
        val viaServer = {
            WearServer(appContext).post("/api/wear/trupp", request.toString().toByteArray(), done)
        }
        HomeScreenPlugin.bus.dispatch(
            request.optString("id"),
            deliver = { HomeScreenPlugin.active?.deliverWidgetAction(JSObject(request.toString())) == true },
            callbacks = object : WidgetActionBus.Callbacks {
                override fun onResult(ok: Boolean, message: String?) =
                    done(if (ok) WearReply.ok(message) else WearReply.failed(WearError.FAILED, message))

                override fun onFallback() = viaServer()
            },
        )
    }

    /**
     * Current state of the teams for "Stand hh:mm" on the watch. Always from the
     * server: the stored state only changes with the teams, and a page that has
     * slept would confirm an old one.
     */
    fun refreshTeams(done: (WearReply) -> Unit) {
        val firecallId = contexts.load()?.firecall?.id ?: return done(WearReply.failed(WearError.NO_FIRECALL))
        val store = AtemschutzWidgetStore(appContext)
        val before = store.loadJson(firecallId)
        val body = JSONObject().put("firecallId", firecallId).toString().toByteArray()
        WearServer(appContext).post("/api/wear/teams", body) { reply ->
            if (reply.status != WearReply.Status.OK) return@post done(reply)
            if (!store.saveRefreshed(firecallId, before, reply.message.orEmpty())) {
                return@post done(WearReply.failed(WearError.FAILED))
            }
            AtemschutzWidgetProvider.renderAll(appContext)
            WearStatePush.push(appContext)
            done(WearReply.ok())
        }
    }

    private fun collection(context: WearContext, firecallId: String, name: String): CollectionReference {
        val firestore = if (context.firestoreDb.isBlank()) FirebaseFirestore.getInstance()
        else FirebaseFirestore.getInstance(context.firestoreDb)
        return firestore.collection("call").document(firecallId).collection(name)
    }

    companion object {
        private const val TAG = "WearBridge"

        /** The server rejected the last write for the watch. */
        @Volatile private var writeFailed = false
    }
}
