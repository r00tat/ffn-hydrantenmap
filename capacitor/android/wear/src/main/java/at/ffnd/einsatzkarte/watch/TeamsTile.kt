package at.ffnd.einsatzkarte.watch

import android.content.Context
import android.text.format.DateFormat
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders.Column
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.LayoutElementBuilders.Spacer
import androidx.wear.protolayout.ResourceBuilders.Resources
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.button
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.padding
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import com.google.common.util.concurrent.ListenableFuture
import java.util.Date

/** The breathing apparatus teams; a tap on one opens it. */
class TeamsTile : TileService() {

    override fun onTileRequest(request: RequestBuilders.TileRequest): ListenableFuture<Tile> = future {
        val teams = WatchApp.get(this).lastState()?.teams
        val now = System.currentTimeMillis()
        val layout = materialScope(this, request.deviceConfiguration) { layout(teams, now) }
        val tile = Tile.Builder()
            .setResourcesVersion("1")
            .setTileTimeline(Timeline.fromLayoutElement(layout))
        // "Retreat at" becomes "overdue since" also without news from the phone.
        teams?.let { AtemschutzWidgetModel.nextColorChange(it, now) }?.let { tile.setFreshnessIntervalMillis(it - now) }
        tile.build()
    }

    override fun onTileResourcesRequest(request: RequestBuilders.ResourcesRequest): ListenableFuture<Resources> =
        future { Resources.Builder().setVersion("1").build() }

    private fun MaterialScope.layout(teams: AtemschutzWidgetState?, now: Long): LayoutElement {
        // The phone sorts by urgency.
        val shown = teams?.trupps.orEmpty().take(MAX_TEAMS)
        return primaryLayout(
            titleSlot = { text(getString(R.string.teams).layoutString, maxLines = 1) },
            mainSlot = {
                if (shown.isEmpty()) text(getString(R.string.no_teams).layoutString)
                else Column.Builder().setWidth(expand()).setHeight(expand()).apply {
                    shown.forEachIndexed { index, team ->
                        if (index > 0) addContent(Spacer.Builder().setHeight(dp(4f)).build())
                        addContent(teamButton(team, now))
                    }
                }.build()
            },
            bottomSlot = {
                val label = if (shown.isEmpty()) R.string.tile_new_team else R.string.open
                textEdgeButton(onClick = opens(StartAction.TEAMS)) { text(getString(label).layoutString) }
            },
        )
    }

    private fun MaterialScope.teamButton(team: AtemschutzWidgetTrupp, now: Long): LayoutElement = button(
        onClick = opens(StartAction.TEAMS, team.id),
        width = expand(),
        height = expand(),
        // The default cuts the time off on a small watch.
        contentPadding = padding(horizontal = 12f, vertical = 2f),
        labelContent = { text(team.name.layoutString, maxLines = 1) },
        secondaryLabelContent = { text(statusText(this@TeamsTile, team, now).layoutString, maxLines = 1) },
    )

    companion object {
        private const val MAX_TEAMS = 2

        /** Times of day instead of durations: a tile may be shown long after it was drawn. */
        fun statusText(context: Context, team: AtemschutzWidgetTrupp, now: Long): String {
            val retreatAt = team.rueckzugAt
            return when {
                team.status != TruppStatus.IM_EINSATZ -> context.getString(statusText(team.status))
                team.rueckzugSeit != null -> context.getString(R.string.team_retreating)
                team.pausiertSeit != null -> context.getString(R.string.action_pause)
                retreatAt == null -> context.getString(R.string.team_inside)
                now >= retreatAt -> context.getString(R.string.tile_overdue)
                else -> context.getString(R.string.tile_retreat, DateFormat.getTimeFormat(context).format(Date(retreatAt)))
            }
        }

        fun update(context: Context) = getUpdater(context).requestUpdate(TeamsTile::class.java)
    }
}
