package at.ffnd.einsatzkarte.homescreen

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import androidx.core.net.toUri
import at.ffnd.einsatzkarte.R
import java.util.Date

/**
 * Zusagen-Widget (docs/startbildschirm.md): wer für den jüngsten Alarm der
 * eigenen Gruppen zugesagt hat und wer auf welchem Fahrzeug eingeteilt ist.
 * Eingeteilt wird aus dem Widget: Person oder Fahrzeug antippen
 * ([ZusagenActionActivity]) oder „Vorschlag" ([ZusagenQuickActionActivity]).
 *
 * Gerendert wird immer aus [ZusagenWidgetStore]; frisch halten ihn die Kette
 * am Server per FCM ([WidgetFcmService]) und die offene App
 * (`HomeScreen.updateZusagen`). Die Zeit seit dem Alarm zählt ein
 * Chronometer selbst; „Stand" färbt ein Wecker um ([AlarmManager]).
 */
class ZusagenWidgetProvider : AppWidgetProvider() {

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
        // Erstes Widget: Die Web-App meldet das Gerät mit `zusagen` an.
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    override fun onDisabled(context: Context) {
        // Letztes Widget entfernt: kein Wecker mehr, kein Stand mehr.
        ZusagenWidgetStore(context).clear()
        cancelAlarm(context)
        HomeScreenPlugin.notifyRegistrationChanged()
    }

    companion object {
        const val ACTION_RENDER = "at.ffnd.einsatzkarte.ZUSAGEN_RENDER"

        /** Fahrzeugeinteilung der Web-App (src/app/einteilung). */
        const val PATH_EINTEILUNG = "/einteilung"

        private const val REQUEST_ALARM = 2_001

        // Je Widget eigene requestCodes, sonst ersetzen sich die PendingIntents.
        private fun requestCode(appWidgetId: Int, slot: Int) = 4_000_000 + appWidgetId * 10 + slot
        private const val SLOT_OPEN = 1
        private const val SLOT_TEMPLATE = 2
        private const val SLOT_PROPOSE = 3
        private const val SLOT_REFRESH = 4
        private const val SLOT_EMPTY = 5

        /** Rendert alle abgelegten Zusagen-Widgets und plant das Umfärben von „Stand". */
        fun renderAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, ZusagenWidgetProvider::class.java))
            if (ids.isEmpty()) {
                cancelAlarm(context)
                return
            }
            val state = ZusagenWidgetStore(context).load()
            val now = System.currentTimeMillis()
            ids.forEach { id -> render(context, manager, id, state, now) }
            scheduleNext(context, state?.let { ZusagenWidgetModel.nextRender(it, now) })
        }

        private fun render(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
            state: ZusagenWidgetState?,
            now: Long,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_zusagen)

            // Die Daten-URI macht den Intent je Widget eindeutig; sonst teilt
            // Android eine Factory für alle Widgets (Filter.equals ignoriert Extras).
            val adapter = Intent(context, ZusagenWidgetService::class.java)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                .setData("widget://zusagen/$appWidgetId".toUri())
            @Suppress("DEPRECATION") // setRemoteAdapter(Intent): Ersatz erst ab API 31
            views.setRemoteAdapter(R.id.list, adapter)
            views.setEmptyView(R.id.list, R.id.empty)
            views.setTextViewText(
                R.id.empty,
                context.getString(
                    when {
                        state == null -> R.string.widget_zusagen_no_state
                        !state.hasAlarm -> R.string.widget_zusagen_no_alarm
                        else -> R.string.widget_zusagen_empty
                    },
                ),
            )

            views.setTextViewText(
                R.id.title,
                state?.takeIf { it.hasAlarm }?.firecallName?.takeIf { it.isNotBlank() }
                    ?: context.getString(R.string.widget_zusagen_name),
            )
            bindElapsed(context, views, state, now)
            bindStand(context, views, state, now)
            bindCounts(context, views, state)
            bindButtons(context, views, appWidgetId, state)

            // Fill-in-Intents der Zeilen ergänzen Extras — dafür muss die
            // Vorlage veränderlich sein (ab Android 12 ausdrücklich).
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            views.setPendingIntentTemplate(
                R.id.list,
                PendingIntent.getActivity(
                    context,
                    requestCode(appWidgetId, SLOT_TEMPLATE),
                    Intent(context, ZusagenActionActivity::class.java),
                    PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                ),
            )

            manager.updateAppWidget(appWidgetId, views)
            @Suppress("DEPRECATION") // notifyAppWidgetViewDataChanged: Ersatz erst ab API 31
            manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.list)
        }

        /**
         * Zeit seit dem Alarm; das Chronometer zählt in `elapsedRealtime`.
         * Nach einem Tag steht dort Datum und Uhrzeit des Alarms: Das
         * angehaltene Chronometer zeigt das Format ohne `%s` wörtlich.
         */
        private fun bindElapsed(context: Context, views: RemoteViews, state: ZusagenWidgetState?, now: Long) {
            val elapsedNow = SystemClock.elapsedRealtime()
            if (state == null || !state.hasAlarm || state.alarmAt <= 0) {
                views.setChronometer(R.id.elapsed, elapsedNow, null, false)
                views.setViewVisibility(R.id.elapsed, View.GONE)
                return
            }
            views.setChronometerCountDown(R.id.elapsed, false)
            if (ZusagenWidgetModel.countsElapsed(state, now)) {
                views.setChronometer(R.id.elapsed, elapsedNow - (now - state.alarmAt).coerceAtLeast(0), null, true)
            } else {
                val alarm = Date(state.alarmAt)
                val text = DateFormat.getDateFormat(context).format(alarm) + " " +
                    DateFormat.getTimeFormat(context).format(alarm)
                views.setChronometer(R.id.elapsed, elapsedNow, text.replace("%", ""), false)
            }
            views.setViewVisibility(R.id.elapsed, View.VISIBLE)
        }

        private fun bindStand(context: Context, views: RemoteViews, state: ZusagenWidgetState?, now: Long) {
            if (state == null || state.generatedAt <= 0) {
                views.setViewVisibility(R.id.stand, View.GONE)
                return
            }
            views.setViewVisibility(R.id.stand, View.VISIBLE)
            views.setTextViewText(
                R.id.stand,
                context.getString(
                    R.string.widget_zusagen_stand,
                    DateFormat.getTimeFormat(context).format(Date(state.generatedAt)),
                ),
            )
            views.setTextColor(
                R.id.stand,
                context.getColor(
                    if (ZusagenWidgetModel.isStale(state, now)) R.color.widget_stale
                    else R.color.widget_on_surface_variant,
                ),
            )
        }

        /** „12 Zusagen · 4 ATS · 9/14 eingeteilt". */
        private fun bindCounts(context: Context, views: RemoteViews, state: ZusagenWidgetState?) {
            if (state == null || !state.hasAlarm) {
                views.setViewVisibility(R.id.counts, View.INVISIBLE)
                return
            }
            val counts = ZusagenWidgetModel.counts(state)
            val text = listOf(
                context.resources.getQuantityString(R.plurals.widget_zusagen_count, counts.zusagen, counts.zusagen),
                context.getString(R.string.widget_zusagen_count_ats, counts.ats),
                context.getString(R.string.widget_zusagen_count_assigned, counts.assigned, counts.zusagen),
            ).joinToString(context.getString(R.string.widget_separator))
            views.setTextViewText(R.id.counts, text)
            views.setViewVisibility(R.id.counts, View.VISIBLE)
        }

        private fun bindButtons(
            context: Context,
            views: RemoteViews,
            appWidgetId: Int,
            state: ZusagenWidgetState?,
        ) {
            // Titel, Leerzustand und das Symbol rechts öffnen die Fahrzeugeinteilung.
            val open = StartIntents.pendingForPath(context, PATH_EINTEILUNG, requestCode(appWidgetId, SLOT_OPEN))
            views.setOnClickPendingIntent(R.id.open, open)
            views.setOnClickPendingIntent(R.id.title, open)
            views.setOnClickPendingIntent(
                R.id.empty,
                StartIntents.pendingForPath(context, PATH_EINTEILUNG, requestCode(appWidgetId, SLOT_EMPTY)),
            )
            views.setOnClickPendingIntent(
                R.id.refresh,
                ZusagenQuickActionActivity.pending(
                    context,
                    ZusagenActionInput.ACTION_REFRESH,
                    requestCode(appWidgetId, SLOT_REFRESH),
                ),
            )

            // Ohne Schreibrecht kein Vorschlag; ohne Einteilungsregeln ausgegraut.
            if (state == null || !state.hasAlarm || !state.canWrite) {
                views.setViewVisibility(R.id.propose, View.GONE)
                return
            }
            views.setViewVisibility(R.id.propose, View.VISIBLE)
            val label = state.proposeLabel
            views.setTextViewText(
                R.id.propose,
                context.getString(
                    if (label == ProposeLabel.AUFFUELLEN) R.string.widget_zusagen_fill else R.string.widget_zusagen_propose,
                ),
            )
            if (label == null) {
                views.setTextColor(R.id.propose, context.getColor(R.color.widget_disabled))
                views.setContentDescription(R.id.propose, context.getString(R.string.widget_zusagen_propose_disabled))
                views.setOnClickPendingIntent(R.id.propose, null)
            } else {
                views.setTextColor(R.id.propose, context.getColor(R.color.widget_on_surface))
                views.setContentDescription(R.id.propose, null)
                views.setOnClickPendingIntent(
                    R.id.propose,
                    ZusagenQuickActionActivity.pending(
                        context,
                        ZusagenActionInput.ACTION_PROPOSE,
                        requestCode(appWidgetId, SLOT_PROPOSE),
                    ),
                )
            }
        }

        /** Ein Wecker für alle Widgets, nicht exakt; wie beim Atemschutz-Widget. */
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
                Intent(context, ZusagenWidgetProvider::class.java).setAction(ACTION_RENDER),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
    }
}
