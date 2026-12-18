package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.AutoCompleteTextView
import android.widget.Button
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import at.ffnd.einsatzkarte.R
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.util.UUID

/**
 * Popup „Neuer Trupp" am Atemschutz-Widget (docs/startbildschirm.md,
 * „Atemschutz-Widget"): Truppname, Feuerwehr, drei Namen und Einheit. Die
 * Vorschläge legt die offene App ab (`HomeScreen.updateAtemschutzHints`).
 * Gespeichert wird wie bei den anderen Popups über die Web-App
 * (Auftrag `anlegen` → `useTruppActions().anlegen`): Der Trupp ist bereit und
 * wird vom Anlegenden überwacht.
 */
class AtemschutzCreateActivity : AppCompatActivity() {

    private lateinit var firecallId: String
    private lateinit var truppName: EditText
    private lateinit var feuerwehr: AutoCompleteTextView
    private lateinit var names: List<AutoCompleteTextView>
    private lateinit var einheit: AutoCompleteTextView
    private lateinit var message: TextView
    private lateinit var busy: ProgressBar
    private lateinit var save: Button

    private var submitted = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val state = AtemschutzWidgetStore(this).load()
        val id = intent?.getStringExtra(EXTRA_FIRECALL_ID).orEmpty()
        if (state == null || !state.canWrite || id.isBlank() || state.firecallId != id) {
            // Ohne Schreibrecht oder inzwischen ein anderer Einsatz: zur Überwachung.
            startActivity(StartIntents.forPath(this, AtemschutzWidgetProvider.PATH_UEBERWACHUNG))
            finish()
            return
        }
        firecallId = id

        setContentView(R.layout.activity_atemschutz_create)
        truppName = findViewById(R.id.trupp_name)
        feuerwehr = findViewById(R.id.feuerwehr)
        names = listOf(findViewById(R.id.name1), findViewById(R.id.name2), findViewById(R.id.name3))
        einheit = findViewById(R.id.einheit)
        message = findViewById(R.id.message)
        busy = findViewById(R.id.busy)
        save = findViewById(R.id.save)
        applyInsets()

        val hints = AtemschutzWidgetStore(this).loadHints()
        feuerwehr.setAdapter(adapter(hints.feuerwehren))
        AtemschutzCreateInput.defaultFeuerwehr(hints)?.let { feuerwehr.setText(it, false) }
        names.forEach { it.setAdapter(adapter(hints.names)) }
        einheit.setAdapter(adapter(hints.einheiten))
        einheit.setOnFocusChangeListener { _, focused -> if (focused && einheit.text.isEmpty()) einheit.showDropDown() }
        hints.einheit?.let { einheit.setText(it, false) }

        save.setOnClickListener { submit() }
        findViewById<Button>(R.id.cancel).setOnClickListener { finish() }
        names.first().requestFocus()
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
    }

    private fun adapter(values: List<String>) =
        ArrayAdapter(this, android.R.layout.simple_dropdown_item_1line, values)

    /** Wie AtemschutzActionActivity: einrücken, falls das Fenster an die Leisten reicht. */
    private fun applyInsets() {
        val root = findViewById<View>(R.id.action_root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun submit() {
        if (submitted) return
        feuerwehr.error = null
        names.first().error = null
        val result = AtemschutzCreateInput.values(
            truppName = truppName.text?.toString(),
            feuerwehr = feuerwehr.text?.toString(),
            names = names.map { it.text?.toString() },
            einheit = einheit.text?.toString(),
        )
        val values = when (result) {
            AtemschutzCreateInput.Result.MissingFeuerwehr -> {
                feuerwehr.error = getString(R.string.widget_create_feuerwehr_missing)
                feuerwehr.requestFocus()
                return
            }
            AtemschutzCreateInput.Result.MissingNames -> {
                names.first().error = getString(R.string.widget_create_names_missing)
                names.first().requestFocus()
                return
            }
            is AtemschutzCreateInput.Result.Ok -> result.values
        }

        val json = JSObject()
        values.forEach { (key, value) ->
            if (value is List<*>) json.put(key, JSArray(value)) else json.put(key, value)
        }
        val requestId = UUID.randomUUID().toString()
        val request = JSObject()
        request.put("id", requestId)
        request.put("type", AtemschutzActionActivity.WIDGET_TYPE)
        request.put("firecallId", firecallId)
        request.put("action", ACTION)
        request.put("targetId", "")
        request.put("values", json)

        submitted = true
        setBusy(true)
        HomeScreenPlugin.bus.dispatch(
            id = requestId,
            deliver = { HomeScreenPlugin.active?.deliverWidgetAction(request) ?: false },
            callbacks = object : WidgetActionBus.Callbacks {
                override fun onResult(ok: Boolean, message: String?) = runOnUiThread { showResult(ok, message) }

                override fun onFallback() = runOnUiThread {
                    val app = applicationContext
                    app.startActivity(
                        WidgetActionIntents.open(app, AtemschutzActionActivity.WIDGET_TYPE, request.toString()),
                    )
                    Toast.makeText(app, R.string.widget_action_opening_app, Toast.LENGTH_SHORT).show()
                    if (!isFinishing && !isDestroyed) finish()
                }
            },
        )
    }

    private fun showResult(ok: Boolean, text: String?) {
        val shown = text?.takeIf { it.isNotBlank() }
            ?: getString(if (ok) R.string.widget_action_saved else R.string.widget_action_failed)
        if (isFinishing || isDestroyed) {
            Toast.makeText(applicationContext, shown, Toast.LENGTH_LONG).show()
            return
        }
        setBusy(false)
        message.text = shown
        if (ok) {
            window.decorView.postDelayed({ if (!isFinishing) finish() }, CLOSE_DELAY_MS)
        } else {
            // Erneut versuchen erlaubt: neue ID, die Web-App hat nichts gespeichert.
            submitted = false
        }
    }

    private fun setBusy(value: Boolean) {
        busy.visibility = if (value) View.VISIBLE else View.GONE
        save.isEnabled = !value
        if (value) message.text = ""
    }

    companion object {
        const val EXTRA_FIRECALL_ID = "firecallId"
        private const val ACTION = "anlegen"
        private const val CLOSE_DELAY_MS = 900L

        fun intent(context: Context, firecallId: String): Intent =
            Intent(context, AtemschutzCreateActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra(EXTRA_FIRECALL_ID, firecallId)
    }
}
