package at.ffnd.einsatzkarte.gasdetector

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import at.ffnd.einsatzkarte.MainActivity
import at.ffnd.einsatzkarte.R
import at.ffnd.einsatzkarte.radiacode.track.LatLng
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import at.ffnd.einsatzkarte.recording.RecordingControl
import at.ffnd.einsatzkarte.recording.RecordingState
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Holds the connection to the gas detector and the recording while the screen
 * is off. Lives from the connect request until the user disconnects.
 *
 * All state changes happen on the main thread; the plugin only reads.
 */
class GasDetectorService : Service() {

    enum class State(val wireName: String) {
        CONNECTING("connecting"),
        CONNECTED("connected"),
        RECONNECTING("reconnecting"),
        DISCONNECTED("disconnected"),
    }

    /** Why the service gave up, see `GasDetectorFailure` in `gasdetector/types.ts`. */
    enum class Failure(val wireName: String) {
        PAIRING_FAILED("pairingFailed"),
        NO_CHANNELS("noChannels"),
        NOT_FOUND("notFound"),
    }

    private val main = Handler(Looper.getMainLooper())
    private var link: Link? = null
    private val policy = GasConnectionPolicy(SystemClock::elapsedRealtime)
    private var recorder: GasTrackRecorder? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var locationCallback: LocationCallback? = null
    private var position: LatLng? = null
    private var notifiedAt = 0L

    @Volatile var state = State.DISCONNECTED
        private set
    @Volatile var deviceAddress: String? = null
        private set
    @Volatile var deviceName: String? = null
        private set
    @Volatile var reading: GasReading? = null
        private set
    @Volatile var trackLayerId: String? = null
        private set

    /**
     * One connection attempt with its own worker thread. Closing it interrupts
     * a pending pairing or read, so the next attempt never waits for it.
     */
    private inner class Link(private val address: String) {
        private val worker = Executors.newSingleThreadScheduledExecutor { Thread(it, "GasDetector") }
        @Volatile private var session: GasDetectorSession? = null

        fun open() = worker.execute {
            try {
                val opened = GasDetectorSession(
                    applicationContext, address, worker,
                    onReading = { r -> ifCurrent { onReading(r) } },
                    onLost = { ifCurrent { onLinkLost() } },
                )
                session = opened
                opened.start()
                worker.scheduleWithFixedDelay(
                    { refresh(opened) }, REFRESH_MS, REFRESH_MS, TimeUnit.MILLISECONDS,
                )
            } catch (e: GasDetectorGatt.PairingFailed) {
                Log.w(TAG, "pairing failed", e)
                session?.close()
                ifCurrent { giveUp(Failure.PAIRING_FAILED) }
            } catch (e: GasDetectorSession.NoChannels) {
                Log.w(TAG, "no gas channels", e)
                session?.close()
                ifCurrent { if (policy.retriesWithoutChannels()) onLinkLost() else giveUp(Failure.NO_CHANNELS) }
            } catch (e: Exception) {
                Log.w(TAG, "connection attempt failed", e)
                session?.close()
                ifCurrent { onLinkLost() }
            }
        }

        private fun refresh(opened: GasDetectorSession) {
            try {
                opened.refreshSilentChannels()
            } catch (e: Exception) {
                Log.w(TAG, "refresh failed", e)
                ifCurrent { onLinkLost() }
            }
        }

        /** Late events of a closed link must not touch its successor. */
        private fun ifCurrent(block: () -> Unit) {
            main.post { if (link === this) block() }
        }

        fun close() {
            worker.shutdownNow()
            session?.close()
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        createChannel()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_CONNECT -> {
                // Has to follow startForegroundService() in any case.
                updateNotification()
                val address = intent.getStringExtra(EXTRA_ADDRESS)
                if (address == null) shutDown()
                else connect(address, intent.getStringExtra(EXTRA_NAME).orEmpty())
            }
            ACTION_DISCONNECT -> {
                disableAutoConnect()
                shutDown()
            }
            ACTION_STOP_TRACK -> stopTrack()
        }
        return START_NOT_STICKY
    }

    private fun connect(address: String, name: String) {
        if (deviceAddress == address && link != null) {
            GasDetectorPlugin.emitState(state)
            return
        }
        if (deviceAddress != address) stopTrack()
        main.removeCallbacksAndMessages(RECONNECT)
        link?.close()
        reading = null
        deviceAddress = address
        deviceName = name
        policy.connecting()
        setState(State.CONNECTING)
        openLink(address)
    }

    private fun openLink(address: String) {
        link = Link(address).also { it.open() }
    }

    private fun onReading(newReading: GasReading) {
        reading = newReading
        // The session only reports complete readings, so the first one marks
        // the connection as established.
        if (state != State.CONNECTED) {
            policy.connected()
            setState(State.CONNECTED)
        }
        GasDetectorPlugin.emitReading(newReading)
        recorder?.onReading(newReading, position)
        if (SystemClock.elapsedRealtime() - notifiedAt >= NOTIFICATION_INTERVAL_MS) updateNotification()
    }

    private fun onLinkLost() {
        val address = deviceAddress ?: return
        val delay = policy.lost()
        if (delay == null) {
            shutDown(Failure.NOT_FOUND)
            return
        }
        link?.close()
        link = null
        // An old value must not look like a current one.
        reading = null
        setState(State.RECONNECTING)
        main.postAtTime({ openLink(address) }, RECONNECT, SystemClock.uptimeMillis() + delay)
    }

    fun requestStartTrack(config: TrackConfig) = main.post { startTrack(config) }

    /** Main thread only, like the other functions that change the recording. */
    fun startTrack(config: TrackConfig) {
        if (deviceAddress == null) return
        recorder = GasTrackRecorder(config, FirestoreGasMarkerWriter(config.firestoreDb))
        trackLayerId = config.layerId
        policy.recording(true)
        updateResources()
        updateNotification()
        reading?.let { recorder?.onReading(it, position) }
        RecordingControl.changed()
    }

    fun recordingState(): RecordingState? = recorder?.let {
        RecordingState(RecordingMode.GAS, it.paused, it.config.firecallId, it.config.layerId)
    }

    fun setRecordingPaused(paused: Boolean) {
        recorder?.paused = paused
        updateNotification()
        RecordingControl.changed()
    }

    fun requestStopTrack() = main.post { stopTrack() }

    fun requestDisconnect() = main.post { shutDown() }

    fun stopTrack() {
        if (recorder == null) return
        recorder = null
        trackLayerId = null
        policy.recording(false)
        updateResources()
        GasDetectorPlugin.emitTrackStopped()
        RecordingControl.changed()
        if (deviceAddress != null) updateNotification()
    }

    /** Trying again needs the user, so not at the next start either. */
    private fun giveUp(failure: Failure) {
        disableAutoConnect()
        shutDown(failure)
    }

    private fun shutDown(failure: Failure? = null) {
        release(failure)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    /** Safe to call more than once. */
    private fun release(failure: Failure? = null) {
        main.removeCallbacksAndMessages(RECONNECT)
        link?.close()
        link = null
        deviceAddress = null
        deviceName = null
        reading = null
        stopTrack()
        if (state != State.DISCONNECTED) {
            state = State.DISCONNECTED
            GasDetectorPlugin.emitState(state, failure)
        }
        policy.stopped()
        updateResources()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        shutDown()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        release()
        main.removeCallbacksAndMessages(null)
        if (instance === this) instance = null
        super.onDestroy()
    }

    private fun setState(newState: State) {
        state = newState
        updateResources()
        GasDetectorPlugin.emitState(newState)
        updateNotification()
    }

    /**
     * The app must not reconnect on the next start after a deliberate
     * disconnect, even if no page is alive to store that. File and key belong
     * to the Preferences plugin, see `gasdetector/devicePreference.ts`.
     */
    private fun disableAutoConnect() {
        getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE)
            .edit()
            .putString("gasdetector.autoConnect", "false")
            .apply()
    }

    private fun updateResources() {
        updateWakeLock()
        if (policy.needsLocation) startLocation() else stopLocation()
    }

    @SuppressLint("WakelockTimeout") // A measurement has no upper limit.
    private fun updateWakeLock() {
        if (!policy.needsWakeLock) {
            wakeLock?.let { if (it.isHeld) it.release() }
            wakeLock = null
            return
        }
        if (wakeLock != null) return
        val power = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "einsatzkarte:gasdetector")
            .apply { acquire() }
    }

    private fun hasLocationPermission(): Boolean =
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            .any { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED }

    @SuppressLint("MissingPermission")
    private fun startLocation() {
        if (locationCallback != null || !hasLocationPermission()) return
        val callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                result.lastLocation?.let { position = LatLng(it.latitude, it.longitude) }
            }
        }
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L)
            .setMinUpdateIntervalMillis(500L)
            .build()
        LocationServices.getFusedLocationProviderClient(this)
            .requestLocationUpdates(request, callback, Looper.getMainLooper())
            .addOnFailureListener { Log.w(TAG, "location updates failed", it) }
        locationCallback = callback
    }

    private fun stopLocation() {
        locationCallback?.let {
            LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(it)
        }
        locationCallback = null
        position = null
    }

    private fun updateNotification() {
        notifiedAt = SystemClock.elapsedRealtime()
        var type = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            type = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
            // Android 14 throws if the type is used without the permission.
            if (policy.needsLocation && hasLocationPermission()) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type)
    }

    private fun buildNotification(): Notification {
        val recording = recorder != null
        val connected = state == State.CONNECTED
        val title = when {
            !connected -> R.string.gasdetector_connecting
            recorder?.paused == true -> R.string.gasdetector_paused
            recording -> R.string.gasdetector_recording
            else -> R.string.gasdetector_connected
        }
        val current = reading?.withoutStaleValues(System.currentTimeMillis())
        val status = current?.statusText()?.takeIf { it != "OK" }
        val body = listOfNotNull(status, current?.valuesText()?.ifEmpty { null })
            .joinToString(" · ")
            .ifEmpty { getString(R.string.gasdetector_lost) }
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PENDING_FLAGS,
        )
        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_einsatzkarte)
            .setContentTitle(getString(title))
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .addAction(0, getString(R.string.gasdetector_disconnect), action(1, ACTION_DISCONNECT))
        if (recording) {
            builder.addAction(0, getString(R.string.gasdetector_stop), action(2, ACTION_STOP_TRACK))
        }
        return builder.build()
    }

    private fun action(requestCode: Int, name: String): PendingIntent = PendingIntent.getService(
        this, requestCode, Intent(this, GasDetectorService::class.java).setAction(name), PENDING_FLAGS,
    )

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID, getString(R.string.gasdetector_channel), NotificationManager.IMPORTANCE_LOW,
        )
        channel.description = getString(R.string.gasdetector_desc)
        channel.setShowBadge(false)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        private const val TAG = "GasDetector"
        private const val CHANNEL_ID = "gasdetector_connection"
        private const val NOTIFICATION_ID = 4712
        private const val ACTION_CONNECT = "at.ffnd.einsatzkarte.GASDETECTOR_CONNECT"
        private const val ACTION_DISCONNECT = "at.ffnd.einsatzkarte.GASDETECTOR_DISCONNECT"
        private const val ACTION_STOP_TRACK = "at.ffnd.einsatzkarte.GASDETECTOR_STOP_TRACK"
        private const val EXTRA_ADDRESS = "deviceAddress"
        private const val EXTRA_NAME = "deviceName"
        private const val PENDING_FLAGS =
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        private const val REFRESH_MS = 2_500L
        private const val NOTIFICATION_INTERVAL_MS = 1_000L
        /** Handler token of the pending reconnect. */
        private val RECONNECT = Any()

        /** The running service, `null` while no detector is in use. */
        @Volatile var instance: GasDetectorService? = null
            private set

        fun connect(context: Context, address: String, name: String) {
            ContextCompat.startForegroundService(
                context,
                Intent(context, GasDetectorService::class.java)
                    .setAction(ACTION_CONNECT)
                    .putExtra(EXTRA_ADDRESS, address)
                    .putExtra(EXTRA_NAME, name),
            )
        }
    }
}
