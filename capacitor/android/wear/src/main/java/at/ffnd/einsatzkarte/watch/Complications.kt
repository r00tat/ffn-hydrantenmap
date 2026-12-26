package at.ffnd.einsatzkarte.watch

import android.content.ComponentName
import android.content.Context
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.CountDownTimeReference
import androidx.wear.watchface.complications.data.CountUpTimeReference
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.MonochromaticImageComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.TimeDifferenceComplicationText
import androidx.wear.watchface.complications.data.TimeDifferenceStyle
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import java.time.Instant

private fun plain(text: String) = PlainComplicationText.Builder(text).build()

private fun Context.image(icon: Int) = MonochromaticImage.Builder(Icon.createWithResource(this, icon)).build()

/** Time left until the next retreat, otherwise the time since the alarm. The watch face counts. */
class StatusComplication : SuspendingComplicationDataSourceService() {

    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        data(type, plain("12m"), getString(R.string.teams), R.drawable.ic_timer, StartAction.TEAMS)

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        val state = WatchApp.get(this).lastState()
        val type = request.complicationType
        val team = mostUrgent(state?.teams)
        val startedAt = state?.firecall?.takeIf { it.endedAt == null }?.startedAt
        val now = System.currentTimeMillis()
        return when {
            team != null -> {
                val end = team.rueckzugAt!!
                // A countdown would stay at 0 and hide that the time is over.
                val time = if (end > now) countdown(end) else countUp(end, "+^1")
                data(type, time, team.name, R.drawable.ic_timer, StartAction.TEAMS)
            }
            elapsedText(startedAt, now) != null ->
                data(type, countUp(startedAt!!), state.firecall!!.name, R.drawable.ic_timer, StartAction.HOME)
            else -> data(type, plain("–"), getString(R.string.app_name), R.drawable.ic_timer, StartAction.HOME)
        }
    }

    private fun countdown(endMs: Long): ComplicationText = TimeDifferenceComplicationText.Builder(
        TimeDifferenceStyle.SHORT_SINGLE_UNIT, CountDownTimeReference(Instant.ofEpochMilli(endMs)),
    ).build()

    private fun countUp(startMs: Long, template: String = "^1"): ComplicationText =
        TimeDifferenceComplicationText.Builder(
            TimeDifferenceStyle.SHORT_SINGLE_UNIT, CountUpTimeReference(Instant.ofEpochMilli(startMs)),
        ).setText(template).build()

    private fun data(
        type: ComplicationType,
        time: ComplicationText,
        name: String,
        icon: Int,
        action: StartAction,
    ): ComplicationData? = when (type) {
        ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(time, plain(name))
            .setMonochromaticImage(image(icon)).setTapAction(action.pendingIntent(this)).build()
        ComplicationType.LONG_TEXT -> LongTextComplicationData.Builder(plain(name), plain(name))
            .setTitle(time).setMonochromaticImage(image(icon)).setTapAction(action.pendingIntent(this)).build()
        else -> null
    }

    companion object {
        fun update(context: Context) = ComplicationDataSourceUpdateRequester
            .create(context, ComponentName(context, StatusComplication::class.java)).requestUpdateAll()
    }
}

/** Icon that opens one function. */
abstract class ShortcutComplication(
    private val icon: Int,
    private val label: Int,
    private val shortLabel: Int,
    private val action: StartAction,
) : SuspendingComplicationDataSourceService() {

    override fun getPreviewData(type: ComplicationType): ComplicationData? = when (type) {
        ComplicationType.MONOCHROMATIC_IMAGE ->
            MonochromaticImageComplicationData.Builder(image(icon), plain(getString(label)))
                .setTapAction(action.pendingIntent(this)).build()
        // Watch faces with text slots only, limited to about seven characters.
        ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(plain(getString(shortLabel).take(7).trim()), plain(getString(label)))
            .setMonochromaticImage(image(icon)).setTapAction(action.pendingIntent(this)).build()
        else -> null
    }

    override suspend fun onComplicationRequest(request: ComplicationRequest) = getPreviewData(request.complicationType)
}

class AssistantComplication : ShortcutComplication(R.drawable.ic_mic, R.string.assistant, R.string.assistant, StartAction.ASSISTANT)

class MarkerComplication : ShortcutComplication(R.drawable.ic_track, R.string.marker, R.string.marker, StartAction.MARKER)

class TeamsComplication : ShortcutComplication(R.drawable.ic_air, R.string.teams, R.string.teams_short, StartAction.TEAMS)
