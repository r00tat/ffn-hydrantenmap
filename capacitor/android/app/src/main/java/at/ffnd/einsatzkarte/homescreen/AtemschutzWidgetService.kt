package at.ffnd.einsatzkarte.homescreen

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import at.ffnd.einsatzkarte.R
import java.util.Date

/**
 * Zeilen des Atemschutz-Widgets ([AtemschutzWidgetProvider]): je Trupp Punkt,
 * Name, Status, Countdown, Druck · Ziel, Knöpfe und optional der Balken. Bei
 * mehr als acht Trupps folgt eine Zeile „+N weitere".
 */
class AtemschutzWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
        Factory(
            applicationContext,
            intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID),
        )

    private class Factory(
        private val context: Context,
        private val appWidgetId: Int,
    ) : RemoteViewsFactory {

        private var state: AtemschutzWidgetState? = null
        private var showProgress = false

        override fun onCreate() = Unit

        override fun onDataSetChanged() {
            val store = AtemschutzWidgetStore(context)
            state = store.load()
            showProgress = store.showProgress(appWidgetId)
        }

        override fun onDestroy() {
            state = null
        }

        private fun trupps(): List<AtemschutzWidgetTrupp> = state?.trupps.orEmpty()

        private fun hasMoreRow(): Boolean = (state?.more ?: 0) > 0 && trupps().isNotEmpty()

        override fun getCount(): Int = trupps().size + if (hasMoreRow()) 1 else 0

        override fun getViewAt(position: Int): RemoteViews {
            val current = state
            val list = trupps()
            if (current == null || position >= list.size) return moreRow(current?.more ?: 0)
            return truppRow(current, list[position])
        }

        private fun moreRow(more: Int): RemoteViews =
            RemoteViews(context.packageName, R.layout.widget_atemschutz_more).apply {
                setTextViewText(R.id.more, context.resources.getQuantityString(R.plurals.widget_atemschutz_more, more, more))
                setOnClickFillInIntent(R.id.more, fillIn(ACTION_OPEN, null))
            }

        private fun truppRow(state: AtemschutzWidgetState, trupp: AtemschutzWidgetTrupp): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_atemschutz_row)
            val now = System.currentTimeMillis()

            val color = colorRes(AtemschutzWidgetModel.colorAt(trupp, now))
            views.setInt(R.id.dot, "setColorFilter", context.getColor(color))
            views.setTextViewText(R.id.name, trupp.name)
            views.setTextViewText(R.id.status, context.getString(statusRes(trupp)))

            bindCountdown(views, trupp, now, color)
            views.setTextViewText(R.id.detail, detail(trupp, state.generatedAt, now))

            val progress = trupp.fortschritt
            if (showProgress && progress != null) {
                views.setViewVisibility(R.id.progress, View.VISIBLE)
                views.setProgressBar(R.id.progress, 100, progress, false)
            } else {
                views.setViewVisibility(R.id.progress, View.GONE)
            }

            val actions = AtemschutzWidgetModel.actionsFor(trupp, state.canWrite)
            bindButton(views, R.id.btn_primary, actions.getOrNull(0), state, trupp)
            bindButton(views, R.id.btn_secondary, actions.getOrNull(1), state, trupp)

            views.setOnClickFillInIntent(R.id.row, fillIn(ACTION_OPEN, null))
            return views
        }

        /**
         * Das Chronometer zählt in `elapsedRealtime`; Zeitpunkte aus der
         * Nachricht (Wanduhr) werden dorthin umgerechnet. Bis zum Rückzug zählt
         * es abwärts (danach mit Minus weiter), nach dem angetretenen Rückzug
         * die Zeit seither.
         */
        private fun bindCountdown(views: RemoteViews, trupp: AtemschutzWidgetTrupp, now: Long, color: Int) {
            val rueckzugAt = trupp.rueckzugAt
            val rueckzugSeit = trupp.rueckzugSeit
            val elapsedNow = SystemClock.elapsedRealtime()
            when {
                trupp.status != TruppStatus.IM_EINSATZ -> hideCountdown(views)
                rueckzugSeit != null -> {
                    views.setChronometer(R.id.countdown, elapsedNow - (now - rueckzugSeit), null, true)
                    views.setChronometerCountDown(R.id.countdown, false)
                    views.setTextColor(R.id.countdown, context.getColor(R.color.widget_on_surface))
                    views.setViewVisibility(R.id.countdown, View.VISIBLE)
                    views.setViewVisibility(R.id.rueckzug_label, View.VISIBLE)
                }
                rueckzugAt != null -> {
                    views.setChronometer(R.id.countdown, elapsedNow + (rueckzugAt - now), null, true)
                    views.setChronometerCountDown(R.id.countdown, true)
                    views.setTextColor(
                        R.id.countdown,
                        context.getColor(if (color == R.color.widget_ok) R.color.widget_on_surface else color),
                    )
                    views.setViewVisibility(R.id.countdown, View.VISIBLE)
                    views.setViewVisibility(R.id.rueckzug_label, View.GONE)
                }
                else -> hideCountdown(views)
            }
        }

        private fun hideCountdown(views: RemoteViews) {
            views.setChronometer(R.id.countdown, SystemClock.elapsedRealtime(), null, false)
            views.setViewVisibility(R.id.countdown, View.GONE)
            views.setViewVisibility(R.id.rueckzug_label, View.GONE)
        }

        /**
         * „≈ 182 bar (210 bar um 10:38) · OG 2" im Einsatz, sonst
         * „210 bar (10:38) · OG 2" — was fehlt, fällt weg. Vorne steht der
         * vermutete Druck, weil er für die Entscheidung zählt; die Messung
         * dahinter zeigt, worauf er beruht.
         */
        private fun detail(trupp: AtemschutzWidgetTrupp, generatedAt: Long, now: Long): String {
            val parts = mutableListOf<String>()
            val druck = trupp.druck
            if (druck != null) {
                val time = trupp.druckAt?.let { DateFormat.getTimeFormat(context).format(Date(it)) }
                val estimated = AtemschutzWidgetModel.estimatedDruck(trupp, generatedAt, now)
                parts += when {
                    estimated != null && time != null -> context.getString(
                        R.string.widget_atemschutz_druck_estimated, estimated.toString(), druck.toString(), time,
                    )
                    time != null -> context.getString(R.string.widget_atemschutz_druck, druck.toString(), time)
                    else -> "$druck bar"
                }
            }
            trupp.ziel?.let { parts += it }
            return parts.joinToString(context.getString(R.string.widget_separator))
        }

        private fun bindButton(
            views: RemoteViews,
            viewId: Int,
            action: TruppAction?,
            state: AtemschutzWidgetState,
            trupp: AtemschutzWidgetTrupp,
        ) {
            if (action == null) {
                views.setViewVisibility(viewId, View.GONE)
                return
            }
            views.setViewVisibility(viewId, View.VISIBLE)
            views.setImageViewResource(viewId, iconRes(action))
            views.setContentDescription(viewId, context.getString(labelRes(action)))
            views.setOnClickFillInIntent(
                viewId,
                fillIn(action.wire, trupp)
                    .putExtra(AtemschutzActionActivity.EXTRA_FIRECALL_ID, state.firecallId),
            )
        }

        private fun fillIn(action: String, trupp: AtemschutzWidgetTrupp?): Intent =
            Intent().putExtra(AtemschutzActionActivity.EXTRA_ACTION, action).apply {
                if (trupp != null) {
                    putExtra(AtemschutzActionActivity.EXTRA_TRUPP_ID, trupp.id)
                    putExtra(AtemschutzActionActivity.EXTRA_TRUPP_NAME, trupp.name)
                }
            }

        override fun getLoadingView(): RemoteViews? = null

        override fun getViewTypeCount(): Int = 2

        override fun getItemId(position: Int): Long = position.toLong()

        override fun hasStableIds(): Boolean = false
    }

    companion object {
        const val ACTION_OPEN = "open"

        fun colorRes(color: WidgetColor): Int = when (color) {
            WidgetColor.OK -> R.color.widget_ok
            WidgetColor.ACHTUNG -> R.color.widget_achtung
            WidgetColor.KRITISCH, WidgetColor.UEBERSCHRITTEN -> R.color.widget_kritisch
            WidgetColor.NEUTRAL -> R.color.widget_neutral
        }

        fun statusRes(trupp: AtemschutzWidgetTrupp): Int = when (trupp.status) {
            TruppStatus.BEREIT -> R.string.widget_atemschutz_status_bereit
            TruppStatus.ZUGETEILT -> R.string.widget_atemschutz_status_zugeteilt
            TruppStatus.IM_EINSATZ ->
                if (trupp.pausiertSeit != null) R.string.widget_atemschutz_status_pause
                else R.string.widget_atemschutz_status_imEinsatz
            TruppStatus.ZURUECK -> R.string.widget_atemschutz_status_zurueck
        }

        fun iconRes(action: TruppAction): Int = when (action) {
            TruppAction.ABMARSCH -> R.drawable.ic_widget_play
            TruppAction.DRUCKABFRAGE -> R.drawable.ic_widget_add
            TruppAction.RUECKKEHR -> R.drawable.ic_widget_stop
            TruppAction.BEREIT -> R.drawable.ic_widget_replay
        }

        fun labelRes(action: TruppAction): Int = when (action) {
            TruppAction.ABMARSCH -> R.string.widget_action_abmarsch
            TruppAction.DRUCKABFRAGE -> R.string.widget_action_druckabfrage
            TruppAction.RUECKKEHR -> R.string.widget_action_rueckkehr
            TruppAction.BEREIT -> R.string.widget_action_bereit_short
        }
    }
}
