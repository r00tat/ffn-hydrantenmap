package at.ffnd.einsatzkarte.wear

import android.os.Handler
import android.os.Looper
import android.util.Log
import at.ffnd.einsatzkarte.homescreen.WidgetDevice
import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearNote
import at.ffnd.einsatzkarte.wearlink.WearPaths
import at.ffnd.einsatzkarte.wearlink.WearReply
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONObject

/**
 * Requests of the watch. Google Play services only delivers messages of the
 * same package with the same signature and starts the process if needed.
 */
class WearRequestService : WearableListenerService() {
    private val main = Handler(Looper.getMainLooper())

    override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray>? {
        val bridge = WearBridge(applicationContext)
        WidgetDevice.markWatchSeen(applicationContext)
        return when (path) {
            WearPaths.STATE -> onMain { bridge.state().toBytes() }
            WearPaths.COMMAND -> onMain {
                val command = WearCommand.of(String(request))
                (if (command == null) bridge.state(WearError.FAILED) else bridge.execute(command)).toBytes()
            }
            // Already off the main thread here.
            WearPaths.POINTS -> try {
                val batch = requireNotNull(PointsBatch.parse(request)) { "unreadable batch" }
                Tasks.forResult(bridge.addPoints(batch).toBytes())
            } catch (e: Exception) {
                Log.w(TAG, "points of the watch failed", e)
                Tasks.forException(e)
            }
            WearPaths.NOTE -> onMain {
                val note = WearNote.parse(request)
                (if (note == null) WearReply.failed(WearError.FAILED) else bridge.addNote(note)).toBytes()
            }
            WearPaths.TRUPP -> job(request) { json, done -> bridge.runTruppAction(json, done) }
            WearPaths.REFRESH_TEAMS -> job(request) { _, done -> bridge.refreshTeams(done) }
            WearPaths.ASSISTANT -> job(request) { _, done ->
                WearServer(applicationContext).post("/api/wear/assistant", request, done)
            }
            else -> null
        }
    }

    /** Answers with the result, or with PENDING if that takes too long for one request. */
    private fun job(
        request: ByteArray,
        start: (request: JSONObject, done: (WearReply) -> Unit) -> Unit,
    ): Task<ByteArray> {
        val json = runCatching { JSONObject(String(request)) }.getOrNull()
        val id = json?.optString("id")
        if (id.isNullOrEmpty()) return Tasks.forResult(WearReply.failed(WearError.FAILED).toBytes())
        val source = TaskCompletionSource<ByteArray>()
        main.post {
            val stopWaiting = jobs.run(id, { done -> start(json, done) }) { source.trySetResult(it.toBytes()) }
            main.postDelayed({
                stopWaiting()
                source.trySetResult(WearReply.PENDING.toBytes())
            }, WAIT_MS)
        }
        return source.task
    }

    private fun onMain(block: () -> ByteArray): Task<ByteArray> {
        val source = TaskCompletionSource<ByteArray>()
        main.post {
            try {
                source.setResult(block())
            } catch (e: Exception) {
                Log.w(TAG, "request of the watch failed", e)
                source.setException(e)
            }
        }
        return source.task
    }

    private companion object {
        const val TAG = "WearRequest"
        const val WAIT_MS = 3_000L

        /** Outlives the service, which ends between two requests. */
        val jobs = WearJobs()
    }
}
