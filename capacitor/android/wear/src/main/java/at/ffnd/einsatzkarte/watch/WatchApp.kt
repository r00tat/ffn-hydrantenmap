package at.ffnd.einsatzkarte.watch

import android.content.Context
import java.io.File

/** What the service and the open app share within the process. */
class WatchApp private constructor(context: Context) {
    val phone = PhoneClient(context)
    val files = TrackFiles(File(context.filesDir, "tracks"))
    val upload = TrackUpload(files, phone::send)

    companion object {
        @Volatile private var instance: WatchApp? = null

        fun get(context: Context): WatchApp = instance ?: synchronized(this) {
            instance ?: WatchApp(context.applicationContext).also { instance = it }
        }
    }
}
