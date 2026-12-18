package at.ffnd.einsatzkarte.homescreen

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import at.ffnd.einsatzkarte.MainActivity
import at.ffnd.einsatzkarte.StartPath

/**
 * Intents, die die App auf einer bestimmten Seite öffnen — derselbe Weg wie
 * die App-Shortcuts: Extra [StartPath.EXTRA], ausgewertet von
 * `MainActivity.openStartPath`.
 */
object StartIntents {

    fun forPath(context: Context, path: String): Intent =
        Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(StartPath.EXTRA, path)

    /**
     * @param requestCode je Widget und Knopf verschieden — sonst ersetzt ein
     *     PendingIntent das andere, weil sich die Intents nur im Extra
     *     unterscheiden.
     */
    fun pendingForPath(context: Context, path: String, requestCode: Int): PendingIntent =
        PendingIntent.getActivity(
            context,
            requestCode,
            forPath(context, path),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    /** Nur Pfade der eigenen Seite — wie StartPath.resolve. */
    fun isOwnPath(path: String?): Boolean =
        path != null && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\")
}
