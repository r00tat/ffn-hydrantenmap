package at.ffnd.einsatzkarte.wear

import android.os.Handler
import android.os.Looper
import android.util.Log
import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearPaths
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.WearableListenerService

/**
 * Requests of the watch. Google Play services only delivers messages of the
 * same package with the same signature and starts the process if needed.
 */
class WearRequestService : WearableListenerService() {
    private val main = Handler(Looper.getMainLooper())

    override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray>? {
        val bridge = WearBridge(applicationContext)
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
            else -> null
        }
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
    }
}
