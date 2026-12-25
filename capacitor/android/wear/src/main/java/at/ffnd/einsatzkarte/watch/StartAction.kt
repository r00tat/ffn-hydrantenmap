package at.ffnd.einsatzkarte.watch

import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** What tile, complications and notifications open directly. */
enum class StartAction(val wire: String) {
    HOME("home"),
    ASSISTANT("assistant"),
    MARKER("marker"),
    TEAMS("teams");

    fun pendingIntent(context: Context): PendingIntent = PendingIntent.getActivity(
        context,
        ordinal,
        Intent(context, MainActivity::class.java).putExtra(EXTRA, wire).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    companion object {
        const val EXTRA = "start"

        /** Only once per intent, not again after a rotation or restart. */
        fun take(intent: Intent?): StartAction? =
            entries.find { it.wire == intent?.getStringExtra(EXTRA) }?.also { intent?.removeExtra(EXTRA) }
    }
}
