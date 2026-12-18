package at.ffnd.einsatzkarte.homescreen

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import androidx.core.content.edit
import at.ffnd.einsatzkarte.R
import org.json.JSONException
import org.json.JSONObject

/**
 * Schnellstart-Widget: ein Symbol für genau ein Ziel — eine feste
 * Startaktion ([LaunchTarget]) oder einen Menüpunkt der Web-App
 * ([LaunchMenuItem]). Das Ziel wählt [QuickLaunchConfigActivity] beim
 * Ablegen, gespeichert je Widget-ID.
 *
 * Ein Menüpunkt wird samt Name, Pfad und Symbol gespeichert, nicht nur als
 * Kennung: Das Widget muss auch zeichnen können, wenn das Menü gerade nicht
 * vorliegt. Kommt ein neues Menü, zieht [refreshFromMenu] Name und Symbol
 * nach (etwa nach einem Sprachwechsel).
 *
 * Neben den App-Shortcuts, weil die meisten Launcher beim langen Tippen auf
 * das App-Icon nur die ersten vier Shortcuts zeigen.
 */
class QuickLaunchWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { render(context, manager, it) }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        prefs(context).edit {
            appWidgetIds.forEach {
                remove(targetKey(it))
                remove(itemKey(it))
            }
        }
    }

    companion object {
        private const val PREFS = "quick_launch_widget"

        /** requestCode-Bereich der Schnellstart-Widgets, je Widget-ID versetzt. */
        private const val REQUEST_BASE = 20_000

        private fun prefs(context: Context) =
            context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        private fun targetKey(appWidgetId: Int) = "target_$appWidgetId"
        private fun itemKey(appWidgetId: Int) = "item_$appWidgetId"

        fun saveTarget(context: Context, appWidgetId: Int, target: LaunchTarget) {
            prefs(context).edit {
                putString(targetKey(appWidgetId), target.id)
                remove(itemKey(appWidgetId))
            }
        }

        fun saveItem(context: Context, appWidgetId: Int, item: LaunchMenuItem) {
            prefs(context).edit {
                putString(itemKey(appWidgetId), item.toJson().toString())
                remove(targetKey(appWidgetId))
            }
        }

        private fun loadItem(context: Context, appWidgetId: Int): LaunchMenuItem? {
            val raw = prefs(context).getString(itemKey(appWidgetId), null) ?: return null
            return try {
                LaunchMenuItem.fromJson(JSONObject(raw))
            } catch (_: JSONException) {
                null
            }
        }

        fun render(context: Context, manager: AppWidgetManager, appWidgetId: Int) {
            val views = RemoteViews(context.packageName, R.layout.widget_quick_launch)
            val item = loadItem(context, appWidgetId)
            val path: String
            if (item != null) {
                views.setImageViewBitmap(R.id.quick_launch_icon, LaunchIcons.bitmap(context, item.iconPath))
                views.setTextViewText(R.id.quick_launch_label, item.label)
                path = item.path
            } else {
                // Ohne Auswahl (oder mit einem Ziel, das es nicht mehr gibt) die Karte.
                val target = LaunchTarget.byId(prefs(context).getString(targetKey(appWidgetId), null))
                    ?: LaunchTarget.byId("map")!!
                views.setImageViewResource(R.id.quick_launch_icon, target.iconRes)
                views.setTextViewText(R.id.quick_launch_label, context.getString(target.labelRes))
                path = target.path
            }
            views.setOnClickPendingIntent(
                R.id.quick_launch_root,
                StartIntents.pendingForPath(context, path, REQUEST_BASE + appWidgetId),
            )
            manager.updateAppWidget(appWidgetId, views)
        }

        /**
         * Übernimmt Name, Pfad und Symbol aus dem neuen Menü für alle Widgets
         * mit einem Menüpunkt. Fehlt der Punkt im Menü (etwa Recht entzogen),
         * bleibt das Widget, wie es ist — die Seite prüft das Recht selbst.
         */
        fun refreshFromMenu(context: Context, sections: List<LaunchMenuSection>) {
            val byId = sections.flatMap { it.items }.associateBy { it.id }
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, QuickLaunchWidgetProvider::class.java))
            ids.forEach { appWidgetId ->
                val current = loadItem(context, appWidgetId) ?: return@forEach
                val fresh = byId[current.id] ?: return@forEach
                if (fresh != current) {
                    saveItem(context, appWidgetId, fresh)
                    render(context, manager, appWidgetId)
                }
            }
        }
    }
}
