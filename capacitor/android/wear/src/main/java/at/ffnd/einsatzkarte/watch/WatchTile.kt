package at.ffnd.einsatzkarte.watch

import android.content.ComponentName
import android.content.Context
import android.text.format.DateFormat
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders.Column
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.LayoutElementBuilders.Spacer
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ResourceBuilders.AndroidImageResourceByResId
import androidx.wear.protolayout.ResourceBuilders.ImageResource
import androidx.wear.protolayout.ResourceBuilders.Resources
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.buttonGroup
import androidx.wear.protolayout.material3.icon
import androidx.wear.protolayout.material3.iconButton
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.LayoutModifier
import androidx.wear.protolayout.modifiers.contentDescription
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import at.ffnd.einsatzkarte.wearlink.WearState
import com.google.common.util.concurrent.ListenableFuture
import java.util.Date

internal fun <T> future(build: () -> T): ListenableFuture<T> = CallbackToFutureAdapter.getFuture {
    it.set(build())
    "tile"
}

internal fun Context.opens(action: StartAction, teamId: String? = null): Clickable {
    val extras = mutableMapOf<String, ActionBuilders.AndroidExtra>(StartAction.EXTRA to ActionBuilders.stringExtra(action.wire))
    teamId?.let { extras[StartAction.EXTRA_TEAM] = ActionBuilders.stringExtra(it) }
    return Clickable.Builder()
        .setId("${action.wire}/${teamId.orEmpty()}")
        .setOnClick(ActionBuilders.launchAction(ComponentName(this, MainActivity::class.java), extras))
        .build()
}

/** Firecall, next retreat and the quick actions, one swipe away from the watch face. */
class WatchTile : TileService() {

    override fun onTileRequest(request: RequestBuilders.TileRequest): ListenableFuture<Tile> = future {
        val state = WatchApp.get(this).lastState()
        val layout = materialScope(this, request.deviceConfiguration) { layout(state) }
        Tile.Builder()
            .setResourcesVersion(RESOURCES_VERSION)
            .setTileTimeline(Timeline.fromLayoutElement(layout))
            .build()
    }

    override fun onTileResourcesRequest(
        request: RequestBuilders.ResourcesRequest,
    ): ListenableFuture<Resources> = future {
        val resources = Resources.Builder().setVersion(RESOURCES_VERSION)
        listOf(R.drawable.ic_mic, R.drawable.ic_track, R.drawable.ic_timer).forEach { id ->
            resources.addIdToImageMapping(
                iconId(id),
                ImageResource.Builder()
                    .setAndroidResourceByResId(AndroidImageResourceByResId.Builder().setResourceId(id).build())
                    .build(),
            )
        }
        resources.build()
    }

    private fun MaterialScope.layout(state: WearState?): LayoutElement = primaryLayout(
        titleSlot = {
            text((state?.firecall?.name ?: getString(R.string.no_firecall)).layoutString, maxLines = 1)
        },
        mainSlot = {
            Column.Builder()
                .setWidth(expand())
                .addContent(text(statusText(this@WatchTile, state).layoutString, maxLines = 1))
                .addContent(Spacer.Builder().setHeight(dp(8f)).build())
                .addContent(
                    buttonGroup {
                        buttonGroupItem { action(R.drawable.ic_mic, R.string.assistant, StartAction.ASSISTANT) }
                        buttonGroupItem { action(R.drawable.ic_track, R.string.marker, StartAction.MARKER) }
                        buttonGroupItem { action(R.drawable.ic_timer, R.string.teams, StartAction.TEAMS) }
                    },
                )
                .build()
        },
        bottomSlot = {
            textEdgeButton(onClick = open(StartAction.HOME)) { text(getString(R.string.open).layoutString) }
        },
    )

    private fun MaterialScope.action(icon: Int, label: Int, action: StartAction): LayoutElement = iconButton(
        onClick = open(action),
        width = expand(),
        height = dp(48f),
        modifier = LayoutModifier.contentDescription(getString(label)),
        iconContent = { icon(iconId(icon)) },
    )

    private fun open(action: StartAction) = opens(action)

    companion object {
        /** Changes with the icons. */
        private const val RESOURCES_VERSION = "1"

        private fun iconId(id: Int) = "icon-$id"

        /** Times of day instead of durations: a tile may be shown long after it was drawn. */
        fun statusText(context: Context, state: WearState?): String {
            fun time(ms: Long) = DateFormat.getTimeFormat(context).format(Date(ms))
            val team = mostUrgent(state?.teams)
            if (team != null) return "${team.name}: ${context.getString(R.string.warning_soon, time(team.rueckzugAt!!))}"
            if (state?.firecall?.endedAt != null) return context.getString(R.string.firecall_ended)
            return state?.firecall?.startedAt?.let { context.getString(R.string.since, time(it)) }.orEmpty()
        }

        fun update(context: Context) = getUpdater(context).requestUpdate(WatchTile::class.java)
    }
}
