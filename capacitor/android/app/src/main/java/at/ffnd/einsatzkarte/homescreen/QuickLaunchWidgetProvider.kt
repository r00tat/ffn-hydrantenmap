package at.ffnd.einsatzkarte.homescreen

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import at.ffnd.einsatzkarte.R

/**
 * Schnellstart-Widget: ein Symbol für genau ein [LaunchTarget]. Das Ziel
 * wählt [QuickLaunchConfigActivity] beim Ablegen, gespeichert je Widget-ID.
 *
 * Neben den App-Shortcuts, weil die meisten Launcher beim langen Tippen auf
 * das App-Icon nur die ersten vier Shortcuts zeigen.
 */
class QuickLaunchWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { render(context, manager, it) }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        val edit = prefs(context).edit()
        appWidgetIds.forEach { edit.remove(key(it)) }
        edit.apply()
    }

    companion object {
        private const val PREFS = "quick_launch_widget"

        /** requestCode-Bereich der Schnellstart-Widgets, je Widget-ID versetzt. */
        private const val REQUEST_BASE = 20_000

        private fun prefs(context: Context) =
            context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        private fun key(appWidgetId: Int) = "target_$appWidgetId"

        fun saveTarget(context: Context, appWidgetId: Int, target: LaunchTarget) {
            prefs(context).edit().putString(key(appWidgetId), target.id).apply()
        }

        fun render(context: Context, manager: AppWidgetManager, appWidgetId: Int) {
            // Ohne Auswahl (oder mit einem Ziel, das es nicht mehr gibt) die Karte.
            val target = LaunchTarget.byId(prefs(context).getString(key(appWidgetId), null))
                ?: LaunchTarget.byId("map")!!
            val views = RemoteViews(context.packageName, R.layout.widget_quick_launch)
            views.setImageViewResource(R.id.quick_launch_icon, target.iconRes)
            views.setTextViewText(R.id.quick_launch_label, context.getString(target.labelRes))
            views.setOnClickPendingIntent(
                R.id.quick_launch_root,
                StartIntents.pendingForPath(context, target.path, REQUEST_BASE + appWidgetId),
            )
            manager.updateAppWidget(appWidgetId, views)
        }
    }
}
