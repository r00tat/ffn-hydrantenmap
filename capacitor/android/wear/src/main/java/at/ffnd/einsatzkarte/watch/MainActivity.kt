package at.ffnd.einsatzkarte.watch

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Log
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.concurrent.futures.await
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.wear.remote.interactions.RemoteActivityHelper
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearReply
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity(), WatchActions {
    private val model: WatchViewModel by viewModels()

    /** What the app could not do, as a string resource. */
    private var problem by mutableStateOf<Int?>(null)

    /** Screen to open, set by tile, complication or notification. */
    private var target by mutableStateOf<StartTarget?>(null)

    private var speech: TextToSpeech? = null
    private var speechReady = false
    private var unspoken: String? = null

    private val trackPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        // Without the notification the recording runs all the same.
        problem = R.string.location_denied.takeUnless { Positions.allowed(this) }
        if (problem == null) startTrack()
    }
    private val markerPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        problem = R.string.location_denied.takeUnless { Positions.allowed(this) }
    }
    private val warningPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        enableWarnings()
    }

    // One each, because the process may be gone while the recognizer is open.
    private val markerSpeech = recognizer { model.addMarker(it) }
    private val diarySpeech = recognizer { model.addDiaryEntry(it) }
    private val assistantSpeech = recognizer { model.ask(it) }

    private fun recognizer(onText: (String) -> Unit) =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }?.let(onText)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { model.poll() }
        }
        lifecycleScope.launch { speakNewAnswers() }
        setContent {
            val state by model.state.collectAsState()
            val track by TrackService.track.collectAsState()
            val warnings by WatchApp.get(this).warnings.enabled.collectAsState()
            WatchScreens(state, track, warnings, problem, target, onTargetOpened = { target = null }, actions = this)
        }
        handleStart(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleStart(intent)
    }

    private fun handleStart(intent: Intent) {
        val start = StartAction.take(intent) ?: return
        if (start.action == StartAction.ASSISTANT) askAssistant() else target = start
    }

    override fun start(mode: RecordingMode) {
        problem = null
        when (mode) {
            RecordingMode.RADIACODE -> model.execute(WearCommand.START_RADIACODE)
            RecordingMode.GAS -> model.execute(WearCommand.START_GAS)
            RecordingMode.GPS ->
                if (Positions.allowed(this)) startTrack() else trackPermissions.launch(locationPermissions(notify = true))
        }
    }

    private fun startTrack() {
        model.state.value.phone?.firecall?.let { TrackService.start(this, it.id) }
    }

    override fun retryConnection() = model.retryConnection()

    override fun openStoreOnPhone() {
        val store = Intent(Intent.ACTION_VIEW)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setData(Uri.parse("market://details?id=$packageName"))
        lifecycleScope.launch {
            val text = try {
                RemoteActivityHelper(this@MainActivity).startRemoteActivity(store).await()
                R.string.continue_on_phone
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("MainActivity", "opening the store on the phone failed", e)
                R.string.store_failed
            }
            Toast.makeText(this@MainActivity, text, Toast.LENGTH_LONG).show()
        }
    }

    override fun execute(command: WearCommand) = model.execute(command)
    override fun pauseTrack(paused: Boolean) = TrackService.setPaused(this, paused)
    override fun stopTrack() = TrackService.stop(this)

    /** @return whether the marker screen may go on; otherwise Android is asking */
    override fun mayLocate(): Boolean {
        problem = null
        if (Positions.allowed(this)) return true
        markerPermissions.launch(locationPermissions(notify = false))
        return false
    }

    override fun dictateMarker() = listen(markerSpeech::launch, R.string.speak_marker)
    override fun addUnnamedMarker() = model.addMarker("")
    override fun dictateDiaryEntry() = listen(diarySpeech::launch, R.string.speak_diary)
    override fun askAssistant() {
        speech?.stop()
        listen(assistantSpeech::launch, R.string.speak_assistant)
    }

    private fun listen(launch: (Intent) -> Unit, prompt: Int) {
        problem = null
        try {
            launch(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_PROMPT, getString(prompt)),
            )
        } catch (e: ActivityNotFoundException) {
            problem = R.string.speech_unavailable
        }
    }

    override fun createTeam() = model.createTeam()
    override fun refreshTeams() = model.refreshTeams()

    override fun runTeamStep(teamId: String, step: TeamStep, timeMs: Long, pressure: Int?) {
        model.runTeamStep(teamId, step, timeMs, pressure)
        // Whoever starts a team here supervises it here, unless they once decided otherwise.
        if (step == TeamStep.START && !WatchApp.get(this).warnings.isDecided) setWarnings(true)
    }

    override fun setWarnings(enabled: Boolean) {
        problem = null
        val mayAsk = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        when {
            !enabled -> model.setWarnings(false)
            mayAsk && !notificationsOn() -> warningPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else -> enableWarnings()
        }
    }

    /** A switch that is on but cannot warn would be worse than none. */
    private fun enableWarnings() {
        val allowed = notificationsOn()
        model.setWarnings(allowed)
        if (!allowed) problem = R.string.notifications_denied
    }

    private fun notificationsOn() = NotificationManagerCompat.from(this).areNotificationsEnabled()

    private suspend fun speakNewAnswers() {
        model.state
            .map { state -> state.outcome?.takeIf { it.isAssistant }?.reply }
            .distinctUntilChanged { old, new -> old === new }
            // Not again after the activity has been recreated.
            .drop(1)
            .filterNotNull()
            .collect { if (it.status == WearReply.Status.OK) speak(it.message.orEmpty()) }
    }

    private fun speak(text: String) {
        unspoken = text
        if (speech == null) {
            speech = TextToSpeech(this) { status ->
                speechReady = status == TextToSpeech.SUCCESS
                // The assistant answers in German, whatever the watch is set to.
                if (speechReady) speech?.setLanguage(Locale.GERMAN)
                speakPending()
            }
        } else {
            speakPending()
        }
    }

    private fun speakPending() {
        if (!speechReady) return
        unspoken?.let { speech?.speak(it, TextToSpeech.QUEUE_FLUSH, null, "answer") }
        unspoken = null
    }

    override fun onDestroy() {
        speech?.shutdown()
        super.onDestroy()
    }

    private fun locationPermissions(notify: Boolean): Array<String> = buildList {
        add(Manifest.permission.ACCESS_FINE_LOCATION)
        add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (notify && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
    }.toTypedArray()
}
