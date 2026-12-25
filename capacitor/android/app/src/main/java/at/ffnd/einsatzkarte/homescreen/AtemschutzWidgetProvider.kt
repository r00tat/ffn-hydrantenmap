package at.ffnd.einsatzkarte.homescreen

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import androidx.core.net.toUri
import at.ffnd.einsatzkarte.R
import java.util.Date

/**
 * Atemschutz-Widget (docs/startbildschirm.md): die Trupps des in der App
 * gewählten Einsatzes mit Restzeit, Druck und Ziel, dazu Knöpfe für Abmarsch,
 * Druckabfrage, Rückkehr und „wieder bereit".
 *
 * Gerendert wird immer aus [AtemschutzWidgetStore]; frisch halten ihn die
 * offene App (`HomeScreen.updateAtemschutz`) und FCM ([WidgetFcmService]).
 * Ohne Netz zählt der Countdown selbst (Chronometer), und die Farbwechsel
 * zeichnet ein Wecker ([AlarmManager]) zum nächsten `achtungAt`/`kritischAt`.
 *
 * Die Zeilen liefert [AtemschutzWidgetService]. Ihre Knöpfe tragen nur
 * Fill-in-Intents; die Vorlage startet [AtemschutzActionActivity].
 */
class AtemschutzWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        renderAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_RENDER) {
            renderAll(context)
            return
        }
        super.onReceive(context, intent)
    }

    override fun onEnabled(context: Context) {
        // Erstes Widget: Die Web-App meldet das Gerät mit `atemschutz` an.
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        val store = AtemschutzWidgetStore(context)
        appWidgetIds.forEach { store.remove(it) }
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    override fun onDisabled(context: Context) {
        // Letztes Widget entfernt: kein Wecker mehr, kein Stand mehr.
        // Die Uhr liest denselben Stand (docs/wear-os.md).
        if (!WidgetDevice.hasWatch(context)) AtemschutzWidgetStore(context).clear()
        cancelAlarm(context)
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    companion object {
        const val ACTION_RENDER = "at.ffnd.einsatzkarte.ATEMSCHUTZ_RENDER"

        private const val REQUEST_ALARM = 2_000

        // Je Widget eigene requestCodes, sonst ersetzen sich die PendingIntents.
        private fun requestCode(appWidgetId: Int, slot: Int) = 3_000_000 + appWidgetId * 10 + slot
        private const val SLOT_HEADER = 1
        private const val SLOT_TEMPLATE = 2
        private const val SLOT_SWITCH = 3
        private const val SLOT_EMPTY = 4
        private const val SLOT_ADD = 5

        /** Rendert alle abgelegten Atemschutz-Widgets und plant den nächsten Farbwechsel. */
        fun renderAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, AtemschutzWidgetProvider::class.java))
            if (ids.isEmpty()) {
                cancelAlarm(context)
                return
            }
            val state = AtemschutzWidgetStore(context).load()
            val now = System.currentTimeMillis()
            ids.forEach { id -> render(context, manager, id, state, now) }
            scheduleNext(context, state?.let { AtemschutzWidgetModel.nextRender(it, now) })
        }

        private fun render(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
            state: AtemschutzWidgetState?,
            now: Long,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_atemschutz)

            // Die Daten-URI macht den Intent je Widget eindeutig; sonst teilt
            // Android eine Factory für alle Widgets (Filter.equals ignoriert Extras).
            val adapter = Intent(context, AtemschutzWidgetService::class.java)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                .setData("widget://atemschutz/$appWidgetId".toUri())
            @Suppress("DEPRECATION") // setRemoteAdapter(Intent): Ersatz erst ab API 31
            views.setRemoteAdapter(R.id.list, adapter)
            views.setEmptyView(R.id.list, R.id.empty)
            views.setTextViewText(
                R.id.empty,
                context.getString(
                    if (state == null) R.string.widget_atemschutz_no_state else R.string.widget_atemschutz_empty,
                ),
            )

            views.setTextViewText(
                R.id.title,
                state?.firecallName?.takeIf { it.isNotBlank() }
                    ?: context.getString(R.string.widget_atemschutz_name),
            )
            if (state != null && state.generatedAt > 0) {
                views.setViewVisibility(R.id.stand, View.VISIBLE)
                views.setTextViewText(
                    R.id.stand,
                    context.getString(
                        R.string.widget_atemschutz_stand,
                        DateFormat.getTimeFormat(context).format(Date(state.generatedAt)),
                    ),
                )
                views.setTextColor(
                    R.id.stand,
                    context.getColor(
                        if (AtemschutzWidgetModel.isStale(state, now)) R.color.widget_stale
                        else R.color.widget_on_surface_variant,
                    ),
                )
            } else {
                views.setViewVisibility(R.id.stand, View.GONE)
            }

            // Kopf und Leerzustand öffnen die Überwachung, das Symbol rechts
            // die Einsatzwahl — die App folgt dem dort gewählten Einsatz.
            val openUeberwachung = StartIntents.pendingForPath(
                context,
                PATH_UEBERWACHUNG,
                requestCode(appWidgetId, SLOT_HEADER),
            )
            views.setOnClickPendingIntent(R.id.title, openUeberwachung)
            views.setOnClickPendingIntent(R.id.stand, openUeberwachung)
            views.setOnClickPendingIntent(
                R.id.empty,
                StartIntents.pendingForPath(context, PATH_UEBERWACHUNG, requestCode(appWidgetId, SLOT_EMPTY)),
            )
            // „+": neuer Trupp, nur mit Schreibrecht und gewähltem Einsatz.
            if (state != null && state.canWrite && state.firecallId.isNotBlank()) {
                views.setViewVisibility(R.id.add_trupp, View.VISIBLE)
                views.setOnClickPendingIntent(
                    R.id.add_trupp,
                    PendingIntent.getActivity(
                        context,
                        requestCode(appWidgetId, SLOT_ADD),
                        AtemschutzCreateActivity.intent(context, state.firecallId),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    ),
                )
            } else {
                views.setViewVisibility(R.id.add_trupp, View.GONE)
            }
            views.setOnClickPendingIntent(
                R.id.switch_firecall,
                StartIntents.pendingForPath(context, PATH_EINSAETZE, requestCode(appWidgetId, SLOT_SWITCH)),
            )

            // Fill-in-Intents der Zeilen ergänzen Extras — dafür muss die
            // Vorlage veränderlich sein (ab Android 12 ausdrücklich).
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            views.setPendingIntentTemplate(
                R.id.list,
                PendingIntent.getActivity(
                    context,
                    requestCode(appWidgetId, SLOT_TEMPLATE),
                    Intent(context, AtemschutzActionActivity::class.java),
                    PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                ),
            )

            manager.updateAppWidget(appWidgetId, views)
            @Suppress("DEPRECATION") // notifyAppWidgetViewDataChanged: Ersatz erst ab API 31
            manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.list)
        }

        /**
         * Ein Wecker für alle Widgets. Nicht exakt (±1 min genügt) und ohne
         * eigene Berechtigung; `AllowWhileIdle`, damit der Farbwechsel auch
         * am ruhenden Tablet kommt.
         */
        private fun scheduleNext(context: Context, atMs: Long?) {
            if (atMs == null) {
                cancelAlarm(context)
                return
            }
            val alarm = context.getSystemService(AlarmManager::class.java) ?: return
            alarm.setAndAllowWhileIdle(AlarmManager.RTC, atMs, alarmIntent(context))
        }

        private fun cancelAlarm(context: Context) {
            context.getSystemService(AlarmManager::class.java)?.cancel(alarmIntent(context))
        }

        private fun alarmIntent(context: Context): PendingIntent =
            PendingIntent.getBroadcast(
                context,
                REQUEST_ALARM,
                Intent(context, AtemschutzWidgetProvider::class.java).setAction(ACTION_RENDER),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

        const val PATH_UEBERWACHUNG = "/atemschutzueberwachung"
        const val PATH_EINSAETZE = "/einsaetze"
    }
}
