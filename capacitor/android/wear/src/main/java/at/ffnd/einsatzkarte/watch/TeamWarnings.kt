package at.ffnd.einsatzkarte.watch

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.text.format.DateFormat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.edit
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetModel
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.WidgetColor
import java.util.Date
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

/**
 * Vibrates when a team has to retreat, also without the phone. Off by default:
 * Wear OS shows the warning of the phone on the watch anyway (docs/wear-os.md).
 */
class TeamWarnings(private val context: Context) {
    private val prefs = context.getSharedPreferences("team_warnings", Context.MODE_PRIVATE)
    private val notifications = NotificationManagerCompat.from(context)
    private val mutableEnabled = MutableStateFlow(prefs.getBoolean(KEY_ENABLED, false))
    val enabled: StateFlow<Boolean> = mutableEnabled.asStateFlow()

    /** Whether the switch was ever used. */
    val isDecided: Boolean get() = prefs.contains(KEY_ENABLED)

    fun setEnabled(value: Boolean, teams: AtemschutzWidgetState?) {
        prefs.edit { putBoolean(KEY_ENABLED, value) }
        mutableEnabled.value = value
        check(teams)
    }

    /** Warns about what is due and sets the alarm for the next change. */
    @Synchronized
    fun check(teams: AtemschutzWidgetState?) {
        val before = colors()
        val now = System.currentTimeMillis()
        val result = if (enabled.value) checkWarnings(teams, before, now) else WarningCheck(emptyList(), emptyMap())
        if (result.colors != before) {
            prefs.edit { putString(KEY_COLORS, JSONObject(result.colors.mapValues { it.value.wire }).toString()) }
        }
        (before.keys - result.colors.keys).forEach { notifications.cancel(it, NOTIFICATION_ID) }
        result.warnings.forEach(::notify)

        val alarm = PendingIntent.getBroadcast(
            context, 0, Intent(context, WarningReceiver::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val alarms = context.getSystemService(AlarmManager::class.java)
        val next = teams?.takeIf { enabled.value }?.let { AtemschutzWidgetModel.nextColorChange(it, now) }
        // Exact alarms are reserved for clocks and calendars on Google Play.
        if (next == null) alarms.cancel(alarm)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
    }

    private fun colors(): Map<String, WidgetColor> {
        val json = prefs.getString(KEY_COLORS, null)?.let { runCatching { JSONObject(it) }.getOrNull() }
            ?: return emptyMap()
        return json.keys().asSequence()
            .mapNotNull { id -> WidgetColor.fromWire(json.optString(id))?.let { id to it } }.toMap()
    }

    @SuppressLint("MissingPermission") // Without it notify() does nothing.
    private fun notify(warning: TeamWarning) {
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL_ID, context.getString(R.string.warnings), NotificationManager.IMPORTANCE_HIGH)
                .apply {
                    enableVibration(true)
                    vibrationPattern = longArrayOf(0, 600, 200, 600, 200, 600)
                },
        )
        val time = warning.team.rueckzugAt?.let { DateFormat.getTimeFormat(context).format(Date(it)) }.orEmpty()
        val text = if (warning.color == WidgetColor.UEBERSCHRITTEN) R.string.warning_overdue else R.string.warning_soon
        notifications.notify(
            warning.team.id,
            NOTIFICATION_ID,
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_timer)
                .setContentTitle(warning.team.name)
                .setContentText(context.getString(text, time))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setAutoCancel(true)
                .setContentIntent(StartAction.TEAMS.pendingIntent(context, warning.team.id))
                .build(),
        )
    }

    private companion object {
        const val KEY_ENABLED = "enabled"
        const val KEY_COLORS = "colors"
        const val CHANNEL_ID = "teams"
        const val NOTIFICATION_ID = 2
    }
}

class WarningReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = WatchApp.get(context)
        app.warnings.check(app.lastState()?.teams)
        // Its countdown ends with the retreat.
        StatusComplication.update(context)
        TeamsTile.update(context)
    }
}
