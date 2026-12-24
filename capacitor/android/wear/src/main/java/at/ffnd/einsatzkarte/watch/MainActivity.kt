package at.ffnd.einsatzkarte.watch

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val model: WatchViewModel by viewModels()
    private var locationDenied by mutableStateOf(false)

    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        // Without the notification the recording runs all the same.
        locationDenied = !hasLocation()
        if (!locationDenied) startTrack()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { model.poll() }
        }
        setContent {
            val state by model.state.collectAsState()
            val track by TrackService.track.collectAsState()
            WatchScreen(
                state = state,
                track = track,
                locationDenied = locationDenied,
                onStart = ::start,
                onPhoneCommand = model::execute,
                onPauseTrack = { TrackService.setPaused(this, it) },
                onStopTrack = { TrackService.stop(this) },
            )
        }
    }

    private fun start(mode: RecordingMode) {
        when (mode) {
            RecordingMode.RADIACODE -> model.execute(WearCommand.START_RADIACODE)
            RecordingMode.GAS -> model.execute(WearCommand.START_GAS)
            RecordingMode.GPS -> if (hasLocation()) startTrack() else requestPermissions()
        }
    }

    private fun startTrack() {
        locationDenied = false
        model.state.value.phone?.firecall?.let { TrackService.start(this, it.id) }
    }

    private fun hasLocation() = ContextCompat.checkSelfPermission(
        this, Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED

    private fun requestPermissions() {
        val wanted = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) wanted += Manifest.permission.POST_NOTIFICATIONS
        permissions.launch(wanted.toTypedArray())
    }
}
