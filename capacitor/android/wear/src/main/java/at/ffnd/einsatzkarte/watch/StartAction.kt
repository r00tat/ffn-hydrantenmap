package at.ffnd.einsatzkarte.watch

import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** @param teamId the team to open with [StartAction.TEAMS] */
data class StartTarget(val action: StartAction, val teamId: String? = null)

/** What tile, complications and notifications open directly. */
enum class StartAction(val wire: String) {
    HOME("home"),
    ASSISTANT("assistant"),
    MARKER("marker"),
    TEAMS("teams");

    fun pendingIntent(context: Context, teamId: String? = null): PendingIntent = PendingIntent.getActivity(
        context,
        ordinal,
        Intent(context, MainActivity::class.java)
            // Extras alone do not make two pending intents different.
            .setAction("$wire/${teamId.orEmpty()}")
            .putExtra(EXTRA, wire).putExtra(EXTRA_TEAM, teamId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    companion object {
        const val EXTRA = "start"
        const val EXTRA_TEAM = "team"

        /** Only once per intent, not again after a rotation or restart. */
        fun take(intent: Intent?): StartTarget? =
            entries.find { it.wire == intent?.getStringExtra(EXTRA) }?.let {
                intent?.removeExtra(EXTRA)
                StartTarget(it, intent?.getStringExtra(EXTRA_TEAM))
            }
    }
}
