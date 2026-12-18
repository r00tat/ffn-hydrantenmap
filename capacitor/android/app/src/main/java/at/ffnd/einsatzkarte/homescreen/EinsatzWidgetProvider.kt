package at.ffnd.einsatzkarte.homescreen

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import at.ffnd.einsatzkarte.R
import java.util.TimeZone

/**
 * Einsatz-Widget: jüngster Einsatz mit Stichwort, Alarmzeit und Dauer, dazu
 * Knöpfe für Tagebucheintrag, Einteilung und Sprach-Assistent. Ein Tipp auf
 * den Einsatz öffnet die Karte.
 *
 * Gerendert wird immer aus [EinsatzWidgetStore]. Frisch wird der Stand auf
 * zwei Wegen: die offene App übergibt jeden Wechsel (HomeScreenPlugin), und
 * bei geschlossener App liest [EinsatzWidgetRefresher] beim periodischen
 * Update und beim Tipp auf „Aktualisieren" selbst nach.
 */
class EinsatzWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        renderAll(context)
        refreshAsync(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) {
            refreshAsync(context)
            return
        }
        super.onReceive(context, intent)
    }

    /** Nachlesen über `goAsync`, damit der Broadcast die Abfrage überlebt. */
    private fun refreshAsync(context: Context) {
        val pending = goAsync()
        EinsatzWidgetRefresher.refresh(context) { pending.finish() }
    }

    companion object {
        const val ACTION_REFRESH = "at.ffnd.einsatzkarte.widget.EINSATZ_REFRESH"

        // Je Knopf ein eigener requestCode, sonst ersetzen sich die PendingIntents.
        private const val REQUEST_OPEN = 1_000
        private const val REQUEST_DIARY = 1_001
        private const val REQUEST_EINTEILUNG = 1_002
        private const val REQUEST_ASSISTANT = 1_003
        private const val REQUEST_REFRESH = 1_004

        /** Rendert alle abgelegten Einsatz-Widgets aus dem gespeicherten Stand. */
        fun renderAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, EinsatzWidgetProvider::class.java))
            if (ids.isEmpty()) return
            val views = buildViews(context, EinsatzWidgetStore(context).load())
            manager.updateAppWidget(ids, views)
        }

        private fun buildViews(context: Context, data: EinsatzWidgetData?): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_einsatz)
            bindActions(context, views)
            if (data == null) {
                views.setViewVisibility(R.id.einsatz_empty, View.VISIBLE)
                views.setViewVisibility(R.id.einsatz_details, View.GONE)
                views.setTextViewText(R.id.einsatz_status, context.getString(R.string.widget_einsatz_label))
                return views
            }
            views.setViewVisibility(R.id.einsatz_empty, View.GONE)
            views.setViewVisibility(R.id.einsatz_details, View.VISIBLE)

            val now = System.currentTimeMillis()
            val zone = TimeZone.getDefault()
            val phase = EinsatzWidgetModel.phase(data, now)
            val uebung = data.art == "uebung"
            val statusRes = when {
                phase == EinsatzPhase.RUNNING && uebung -> R.string.widget_einsatz_running_uebung
                phase == EinsatzPhase.RUNNING -> R.string.widget_einsatz_running
                uebung -> R.string.widget_einsatz_last_uebung
                else -> R.string.widget_einsatz_last
            }
            views.setTextViewText(R.id.einsatz_status, context.getString(statusRes))
            views.setTextColor(
                R.id.einsatz_status,
                context.getColor(
                    if (phase == EinsatzPhase.RUNNING) R.color.widget_running
                    else R.color.widget_on_surface_variant,
                ),
            )
            views.setTextViewText(R.id.einsatz_name, data.name)
            views.setTextViewText(R.id.einsatz_description, data.description)
            views.setViewVisibility(
                R.id.einsatz_description,
                if (data.description.isBlank()) View.GONE else View.VISIBLE,
            )

            val dateMs = data.dateMs
            if (dateMs == null) {
                views.setViewVisibility(R.id.einsatz_alarm, View.GONE)
                views.setViewVisibility(R.id.einsatz_separator, View.GONE)
            } else {
                views.setViewVisibility(R.id.einsatz_alarm, View.VISIBLE)
                views.setViewVisibility(R.id.einsatz_separator, View.VISIBLE)
                views.setTextViewText(
                    R.id.einsatz_alarm,
                    context.getString(
                        R.string.widget_einsatz_alarm,
                        EinsatzWidgetModel.formatAlarmTime(dateMs, now, zone),
                    ),
                )
            }

            if (phase == EinsatzPhase.RUNNING && dateMs != null) {
                // Das Chronometer zählt ab `base` in elapsedRealtime — also
                // die Alarmzeit in diese Zeitbasis umrechnen.
                val base = SystemClock.elapsedRealtime() - (now - dateMs)
                views.setChronometer(
                    R.id.einsatz_elapsed,
                    base,
                    context.getString(R.string.widget_einsatz_elapsed),
                    true,
                )
                views.setViewVisibility(R.id.einsatz_elapsed, View.VISIBLE)
                views.setViewVisibility(R.id.einsatz_duration, View.GONE)
            } else {
                views.setChronometer(R.id.einsatz_elapsed, SystemClock.elapsedRealtime(), null, false)
                views.setViewVisibility(R.id.einsatz_elapsed, View.GONE)
                val end = data.abrueckenMs
                if (dateMs != null && end != null) {
                    views.setTextViewText(
                        R.id.einsatz_duration,
                        context.getString(
                            R.string.widget_einsatz_duration,
                            EinsatzWidgetModel.formatDuration(end - dateMs),
                        ),
                    )
                    views.setViewVisibility(R.id.einsatz_duration, View.VISIBLE)
                } else {
                    views.setViewVisibility(R.id.einsatz_duration, View.GONE)
                    views.setViewVisibility(R.id.einsatz_separator, View.GONE)
                }
            }

            views.setTextViewText(
                R.id.einsatz_updated,
                context.getString(
                    R.string.widget_einsatz_updated,
                    EinsatzWidgetModel.formatAlarmTime(data.updatedAtMs, now, zone),
                ),
            )
            return views
        }

        private fun bindActions(context: Context, views: RemoteViews) {
            views.setOnClickPendingIntent(
                R.id.einsatz_root,
                StartIntents.pendingForPath(context, "/map", REQUEST_OPEN),
            )
            views.setOnClickPendingIntent(
                R.id.einsatz_button_diary,
                StartIntents.pendingForPath(context, "/tagebuch?start=diary", REQUEST_DIARY),
            )
            views.setOnClickPendingIntent(
                R.id.einsatz_button_einteilung,
                StartIntents.pendingForPath(context, "/einteilung", REQUEST_EINTEILUNG),
            )
            views.setOnClickPendingIntent(
                R.id.einsatz_button_assistant,
                StartIntents.pendingForPath(context, "/map?start=assistant", REQUEST_ASSISTANT),
            )
            val refresh = Intent(context, EinsatzWidgetProvider::class.java).setAction(ACTION_REFRESH)
            views.setOnClickPendingIntent(
                R.id.einsatz_refresh,
                PendingIntent.getBroadcast(
                    context,
                    REQUEST_REFRESH,
                    refresh,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
        }
    }
}
