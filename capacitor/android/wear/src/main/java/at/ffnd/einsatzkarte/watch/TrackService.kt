package at.ffnd.einsatzkarte.watch

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class WatchTrack(val id: String, val points: Int = 0, val paused: Boolean = false)

/** Records a GPS track on the watch, also with the display off. */
class TrackService : Service() {
    private val app by lazy { WatchApp.get(this) }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var filter = PointFilter()
    private var uploads: Job? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private val location = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            val track = mutableTrack.value ?: return
            val fix = result.lastLocation ?: return
            if (track.paused) return
            val point = TrackPoint(fix.latitude, fix.longitude)
            if (!filter.accept(point, fix.accuracy.takeIf { fix.hasAccuracy() }, System.currentTimeMillis())) return
            app.files.add(track.id, point)
            mutableTrack.value = track.copy(points = track.points + 1)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val firecallId = intent?.getStringExtra(EXTRA_FIRECALL_ID)
        when {
            intent?.action == ACTION_START && firecallId != null -> if (mutableTrack.value == null) start(firecallId)
            intent?.action == ACTION_PAUSE -> setPaused(true)
            intent?.action == ACTION_RESUME -> setPaused(false)
            intent?.action == ACTION_STOP -> stop()
        }
        if (mutableTrack.value == null && intent?.action != ACTION_STOP) stopSelf()
        return START_NOT_STICKY
    }

    @SuppressLint("MissingPermission", "WakelockTimeout") // Checked by the activity; no upper limit.
    private fun start(firecallId: String) {
        val id = UUID.randomUUID().toString()
        createChannel()
        try {
            ServiceCompat.startForeground(
                this, NOTIFICATION_ID, notification(paused = false), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } catch (e: RuntimeException) {
            Log.w(TAG, "cannot record in the background", e)
            return
        }
        app.files.create(id, firecallId, System.currentTimeMillis())
        mutableTrack.value = WatchTrack(id)
        filter = PointFilter()
        // Still held if the previous track is just being handed over.
        if (wakeLock == null) {
            wakeLock = getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "einsatzkarte:track").apply { acquire() }
        }
        LocationServices.getFusedLocationProviderClient(this).requestLocationUpdates(
            LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L).build(),
            location,
            Looper.getMainLooper(),
        ).addOnFailureListener { Log.w(TAG, "location updates failed", it) }
        uploads = scope.launch {
            while (true) {
                delay(UPLOAD_INTERVAL_MS)
                upload()
            }
        }
    }

    private fun setPaused(paused: Boolean) {
        val track = mutableTrack.value ?: return
        mutableTrack.value = track.copy(paused = paused)
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(paused))
    }

    private fun stop() {
        if (mutableTrack.value == null) {
            stopSelf()
            return
        }
        LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(location)
        mutableTrack.value = null
        uploads?.cancel()
        // What the phone does not take now is sent when the app is next open.
        scope.launch {
            upload()
            // A new track may have started in the meantime.
            withContext(Dispatchers.Main) { if (mutableTrack.value == null) stopSelf() }
        }
    }

    private suspend fun upload() {
        try {
            app.upload.run { mutableTrack.value?.id }
        } catch (e: java.io.IOException) {
            Log.w(TAG, "upload failed", e)
        }
    }

    override fun onDestroy() {
        LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(location)
        mutableTrack.value = null
        scope.cancel()
        wakeLock?.let { if (it.isHeld) it.release() }
        super.onDestroy()
    }

    private fun createChannel() = getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL_ID, getString(R.string.gps_watch), NotificationManager.IMPORTANCE_LOW),
    )

    private fun notification(paused: Boolean): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val text = getString(if (paused) R.string.paused else R.string.recording)
        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_track)
            .setContentTitle(getString(R.string.gps_watch))
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
        // Shows the way back to the recording on the watch face.
        OngoingActivity.Builder(this, NOTIFICATION_ID, builder)
            .setStaticIcon(R.drawable.ic_track)
            .setTouchIntent(open)
            .setStatus(Status.Builder().addTemplate(text).build())
            .build()
            .apply(this)
        return builder.build()
    }

    companion object {
        private const val TAG = "TrackService"
        private const val CHANNEL_ID = "track"
        private const val NOTIFICATION_ID = 1
        private const val UPLOAD_INTERVAL_MS = 10_000L
        private const val EXTRA_FIRECALL_ID = "firecallId"
        private const val ACTION_START = "start"
        private const val ACTION_PAUSE = "pause"
        private const val ACTION_RESUME = "resume"
        private const val ACTION_STOP = "stop"

        private val mutableTrack = MutableStateFlow<WatchTrack?>(null)

        /** The track being recorded, changed only on the main thread. */
        val track: StateFlow<WatchTrack?> = mutableTrack.asStateFlow()

        /** Only from the visible app and with the location permission. */
        fun start(context: Context, firecallId: String) = ContextCompat.startForegroundService(
            context, intent(context, ACTION_START).putExtra(EXTRA_FIRECALL_ID, firecallId),
        )

        fun setPaused(context: Context, paused: Boolean) {
            context.startService(intent(context, if (paused) ACTION_PAUSE else ACTION_RESUME))
        }

        fun stop(context: Context) {
            context.startService(intent(context, ACTION_STOP))
        }

        private fun intent(context: Context, action: String) =
            Intent(context, TrackService::class.java).setAction(action)
    }
}
