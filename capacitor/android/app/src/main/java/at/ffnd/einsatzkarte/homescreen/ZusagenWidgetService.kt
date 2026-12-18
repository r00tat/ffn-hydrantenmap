package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import at.ffnd.einsatzkarte.R

/**
 * Zeilen des Zusagen-Widgets ([ZusagenWidgetProvider]): zuerst je Fahrzeug
 * Name, Stärke und fehlende Positionen samt den eingeteilten Namen, dann
 * „Noch nicht eingeteilt" mit Name und Qualifikationen
 * ([ZusagenWidgetModel.rows]). Mit Schreibrecht öffnet ein Tipp das Popup
 * ([ZusagenActionActivity]); ohne bleibt die Liste reine Anzeige.
 */
class ZusagenWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

    private class Factory(private val context: Context) : RemoteViewsFactory {

        private var state: ZusagenWidgetState? = null
        private var rows: List<ZusagenRow> = emptyList()

        override fun onCreate() = Unit

        override fun onDataSetChanged() {
            state = ZusagenWidgetStore(context).load()
            rows = state?.let { ZusagenWidgetModel.rows(it) }.orEmpty()
        }

        override fun onDestroy() {
            state = null
            rows = emptyList()
        }

        override fun getCount(): Int = rows.size

        override fun getViewAt(position: Int): RemoteViews {
            val current = state
            val row = rows.getOrNull(position)
            if (current == null || row == null) return label("")
            return when (row) {
                is ZusagenRow.Vehicle -> vehicleRow(current, row)
                is ZusagenRow.Person -> personRow(current, row.person)
                is ZusagenRow.UnassignedHeader -> label(context.getString(R.string.widget_zusagen_unassigned_header, row.count))
                is ZusagenRow.More -> label(context.resources.getQuantityString(R.plurals.widget_zusagen_more, row.count, row.count))
                    .apply { setOnClickFillInIntent(R.id.label, fillIn(ZusagenActionActivity.KIND_OPEN, current, null)) }
            }
        }

        private fun vehicleRow(state: ZusagenWidgetState, row: ZusagenRow.Vehicle): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_zusagen_vehicle)
            views.setTextViewText(R.id.name, row.vehicle.name)
            views.setTextViewText(R.id.summary, row.vehicle.summary)
            val missing = row.vehicle.missing
            views.setInt(
                R.id.bar,
                "setBackgroundColor",
                context.getColor(if (missing != null) R.color.widget_kritisch else R.color.widget_ok),
            )
            if (missing != null) {
                views.setTextViewText(R.id.missing, context.getString(R.string.widget_zusagen_missing, missing))
                views.setViewVisibility(R.id.missing, View.VISIBLE)
            } else {
                views.setViewVisibility(R.id.missing, View.GONE)
            }
            views.setTextViewText(
                R.id.crew,
                if (row.crew.isEmpty()) {
                    context.getString(R.string.widget_zusagen_vehicle_empty)
                } else {
                    crewText(row.crew)
                },
            )
            if (state.canWrite) {
                views.setOnClickFillInIntent(R.id.row, fillIn(ZusagenActionActivity.KIND_VEHICLE, state, row.vehicle.id))
            }
            return views
        }

        private fun personRow(state: ZusagenWidgetState, person: ZusagenPerson): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_zusagen_person)
            views.setTextViewText(R.id.name, person.name)
            views.setTextViewText(R.id.qualifications, person.qualifications.orEmpty())
            val chips = listOf(R.id.chip1, R.id.chip2, R.id.chip3, R.id.chip4)
            val vehicles = if (state.canWrite) ZusagenActionInput.quickVehicles(state) else emptyList()
            views.setViewVisibility(R.id.chips, if (vehicles.isEmpty()) View.GONE else View.VISIBLE)
            chips.forEachIndexed { index, chip ->
                val vehicle = vehicles.getOrNull(index)
                if (vehicle == null) {
                    // Unsichtbar statt weg: Die Chips behalten dieselbe Breite.
                    views.setViewVisibility(chip, View.INVISIBLE)
                    return@forEachIndexed
                }
                views.setViewVisibility(chip, View.VISIBLE)
                views.setTextViewText(chip, vehicle.name)
                views.setContentDescription(chip, context.getString(R.string.widget_zusagen_quick_chip, vehicle.name))
                views.setTextColor(
                    chip,
                    context.getColor(if (vehicle.missing != null) R.color.widget_kritisch else R.color.widget_on_surface),
                )
                views.setOnClickFillInIntent(
                    chip,
                    fillIn(ZusagenActionActivity.KIND_QUICK_ASSIGN, state, person.id)
                        .putExtra(ZusagenActionActivity.EXTRA_VEHICLE_ID, vehicle.id),
                )
            }
            if (state.canWrite) {
                views.setOnClickFillInIntent(R.id.row, fillIn(ZusagenActionActivity.KIND_PERSON, state, person.id))
            }
            return views
        }

        /** „Horvath **MA** · Back · Köck": Kürzel der Funktion fett. */
        private fun crewText(crew: List<ZusagenPerson>): CharSequence {
            val text = SpannableStringBuilder()
            crew.forEachIndexed { index, person ->
                if (index > 0) text.append(" · ")
                text.append(person.name)
                val function = person.function ?: return@forEachIndexed
                text.append(' ')
                val start = text.length
                text.append(function)
                text.setSpan(StyleSpan(Typeface.BOLD), start, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            return text
        }

        private fun label(text: String): RemoteViews =
            RemoteViews(context.packageName, R.layout.widget_zusagen_label).apply {
                setTextViewText(R.id.label, text)
            }

        private fun fillIn(kind: String, state: ZusagenWidgetState, targetId: String?): Intent =
            Intent()
                .putExtra(ZusagenActionActivity.EXTRA_KIND, kind)
                .putExtra(ZusagenActionActivity.EXTRA_FIRECALL_ID, state.firecallId)
                .apply { if (targetId != null) putExtra(ZusagenActionActivity.EXTRA_TARGET_ID, targetId) }

        override fun getLoadingView(): RemoteViews? = null

        override fun getViewTypeCount(): Int = 3

        override fun getItemId(position: Int): Long = position.toLong()

        override fun hasStableIds(): Boolean = false
    }
}
