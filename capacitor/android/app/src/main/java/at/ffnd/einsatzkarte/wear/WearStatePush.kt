package at.ffnd.einsatzkarte.wear

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import at.ffnd.einsatzkarte.homescreen.WidgetDevice
import at.ffnd.einsatzkarte.wearlink.WearPaths
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable

/**
 * Hands the state to the watch while its app is closed: for the warnings, the
 * tile and the complications. Play Services only sends what has changed.
 */
object WearStatePush {
    private val main = Handler(Looper.getMainLooper())

    fun push(context: Context) {
        if (!WidgetDevice.hasWatch(context)) return
        val app = context.applicationContext
        main.post {
            try {
                val state = WearBridge(app).state()
                    .copy(recordings = emptyList(), radiacode = null, gas = null, error = null, canStart = emptySet())
                Wearable.getDataClient(app)
                    // Not urgent would mean: possibly half an hour later.
                    .putDataItem(PutDataRequest.create(WearPaths.PUSHED_STATE).setData(state.toBytes()).setUrgent())
                    .addOnFailureListener { Log.w(TAG, "state for the watch not sent", it) }
            } catch (e: RuntimeException) {
                Log.w(TAG, "state for the watch not built", e)
            }
        }
    }

    private const val TAG = "WearStatePush"
}
