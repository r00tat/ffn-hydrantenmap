package at.ffnd.einsatzkarte.recording

import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Bridge to [RecordingControl]; the contract is in `recordingControl.ts`. */
@CapacitorPlugin(name = "Recording")
class RecordingPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())

    override fun load() {
        active = this
    }

    override fun handleOnDestroy() {
        if (active === this) active = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        main.post { call.resolve(toJson(RecordingControl.state())) }
    }

    @PluginMethod
    fun pause(call: PluginCall) = setPaused(call, true)

    @PluginMethod
    fun resume(call: PluginCall) = setPaused(call, false)

    private fun setPaused(call: PluginCall, paused: Boolean) {
        main.post {
            if (RecordingControl.setPaused(paused)) call.resolve() else call.reject("nothing is recorded")
        }
    }

    companion object {
        @Volatile private var active: RecordingPlugin? = null

        /** On the main thread, like every change of the recording. */
        internal fun emit(state: RecordingState?) {
            active?.notifyListeners("recordingChanged", toJson(state))
        }

        private fun toJson(state: RecordingState?): JSObject {
            val json = JSObject().put("paused", state?.paused ?: false)
            if (state != null) {
                json.put("mode", state.mode.wire).put("firecallId", state.firecallId)
                state.layerId?.let { json.put("layerId", it) }
            }
            return json
        }
    }
}
