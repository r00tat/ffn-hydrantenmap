package at.ffnd.einsatzkarte.watch

import android.content.Context
import androidx.core.content.edit
import at.ffnd.einsatzkarte.wearlink.WearState
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/** What the services and the open app share within the process. */
class WatchApp private constructor(private val context: Context) {
    val phone = PhoneClient(context)
    val files = TrackFiles(File(context.filesDir, "tracks"))
    val upload = TrackUpload(files, phone::send)
    val warnings = TeamWarnings(context)

    /** For what must arrive although the user has left the app. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val prefs = context.getSharedPreferences("phone", Context.MODE_PRIVATE)

    /** Last state of the phone without anything that is only true for a moment. */
    fun lastState(): WearState? = prefs.getString(KEY, null)?.let { WearState.parse(it.toByteArray()) }

    /** From an answer or pushed by the phone. */
    fun remember(state: WearState) {
        val json = String(state.offline().copy(error = null).toBytes())
        // An open app asks every two seconds.
        if (json == prefs.getString(KEY, null)) return
        prefs.edit { putString(KEY, json) }
        warnings.check(state.teams)
        WatchTile.update(context)
        TeamsTile.update(context)
        StatusComplication.update(context)
    }

    companion object {
        private const val KEY = "state"

        @Volatile private var instance: WatchApp? = null

        fun get(context: Context): WatchApp = instance ?: synchronized(this) {
            instance ?: WatchApp(context.applicationContext).also { instance = it }
        }
    }
}
