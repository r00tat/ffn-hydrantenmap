package at.ffnd.einsatzkarte.homescreen

import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.CompoundButton
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import at.ffnd.einsatzkarte.R
import com.getcapacitor.JSObject
import java.util.UUID

/**
 * Popups am Atemschutz-Widget (docs/startbildschirm.md, „Aufträge vom
 * Widget"): Abmarsch, Druckabfrage, Rückkehr und „wieder bereit". Das Popup
 * erfasst nur die Eingabe; gespeichert wird über die Web-App
 * (`WidgetActionRunner` → `useAtemschutzWidgetAction`) mit denselben
 * Funktionen wie die Dialoge der Überwachung.
 *
 * Zugleich Ziel der Zeilen-Klicks (`action=open`): Die Vorlage der Liste
 * startet immer diese Activity, sie reicht dann an die Überwachung weiter.
 */
class AtemschutzActionActivity : AppCompatActivity() {

    private lateinit var action: TruppAction
    private lateinit var truppId: String
    private lateinit var truppName: String
    private lateinit var firecallId: String

    private lateinit var zeit: EditText
    private lateinit var druck: EditText
    private lateinit var amZiel: CheckBox
    private lateinit var rueckzug: CheckBox
    private lateinit var bemerkung: EditText
    private lateinit var auftrag: EditText
    private lateinit var einsatzziel: EditText
    private lateinit var message: TextView
    private lateinit var busy: ProgressBar
    private lateinit var save: Button
    private lateinit var cancel: Button

    private val openedAt = System.currentTimeMillis()
    private var zeitPrefill = ""
    private var submitted = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val extras = intent?.extras
        val parsed = TruppAction.fromWire(extras?.getString(EXTRA_ACTION))
        val id = extras?.getString(EXTRA_TRUPP_ID).orEmpty()
        val firecall = extras?.getString(EXTRA_FIRECALL_ID).orEmpty()
        if (parsed == null || id.isBlank() || firecall.isBlank()) {
            // Zeile oder „+N weitere" angetippt (action=open): zur Überwachung.
            startActivity(StartIntents.forPath(this, AtemschutzWidgetProvider.PATH_UEBERWACHUNG))
            finish()
            return
        }
        action = parsed
        truppId = id
        firecallId = firecall
        truppName = extras?.getString(EXTRA_TRUPP_NAME).orEmpty()

        setContentView(R.layout.activity_atemschutz_action)
        bindViews()
        applyInsets()
        setupFields()
    }

    private fun bindViews() {
        zeit = findViewById(R.id.zeit)
        druck = findViewById(R.id.druck)
        amZiel = findViewById(R.id.am_ziel)
        rueckzug = findViewById(R.id.rueckzug)
        bemerkung = findViewById(R.id.bemerkung)
        auftrag = findViewById(R.id.auftrag)
        einsatzziel = findViewById(R.id.einsatzziel)
        message = findViewById(R.id.message)
        busy = findViewById(R.id.busy)
        save = findViewById(R.id.save)
        cancel = findViewById(R.id.cancel)
    }

    /**
     * Das Dialogfenster schwebt und liegt normalerweise frei von den Leisten.
     * Reicht es (kleiner Bildschirm, offene Tastatur) bis an den Rand, rückt
     * der Inhalt ein — die Schnellstart-Auswahl lag einmal unter den Leisten.
     */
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

    private fun setupFields() {
        val title = findViewById<TextView>(R.id.title)
        val fields = AtemschutzActionInput.fieldsFor(action)
        title.text = if (action == TruppAction.BEREIT) {
            getString(R.string.widget_action_bereit, truppName)
        } else {
            getString(R.string.widget_action_title, getString(titleRes(action)), truppName)
        }
        zeit.visibility = visible(fields.zeit)
        druck.visibility = visible(fields.druck)
        amZiel.visibility = visible(fields.amZiel)
        rueckzug.visibility = visible(fields.rueckzug)
        bemerkung.visibility = visible(fields.bemerkung)
        auftrag.visibility = visible(fields.auftrag)
        einsatzziel.visibility = visible(fields.einsatzziel)

        zeitPrefill = AtemschutzActionInput.formatTime(openedAt)
        zeit.setText(zeitPrefill)

        if (action == TruppAction.DRUCKABFRAGE) prefillEstimate()

        save.setText(if (action == TruppAction.BEREIT) R.string.widget_action_confirm else R.string.widget_action_save)
        save.setOnClickListener { submit() }
        cancel.setOnClickListener { finish() }

        if (fields.druck) {
            druck.requestFocus()
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        }
    }

    /**
     * A pressure check starts with the estimate; typing replaces it. Reporting
     * arrival or retreat removes an unchanged one: there it would be saved as a
     * reading unnoticed.
     */
    private fun prefillEstimate() {
        val state = AtemschutzWidgetStore(this).load()?.takeIf { it.firecallId == firecallId } ?: return
        val trupp = state.trupps.find { it.id == truppId } ?: return
        val estimate = AtemschutzWidgetModel.suggestedDruck(trupp, state.generatedAt, openedAt)?.toString() ?: return
        druck.setSelectAllOnFocus(true)
        druck.setText(estimate)
        val removeEstimate = CompoundButton.OnCheckedChangeListener { _, isChecked ->
            if (isChecked && druck.text?.toString() == estimate) druck.setText("")
        }
        amZiel.setOnCheckedChangeListener(removeEstimate)
        rueckzug.setOnCheckedChangeListener(removeEstimate)
    }

    private fun submit() {
        if (submitted) return
        zeit.error = null
        druck.error = null

        val fields = AtemschutzActionInput.fieldsFor(action)
        val druckValue = if (!fields.druck) null else {
            when (val result = AtemschutzActionInput.parseDruck(druck.text?.toString())) {
                AtemschutzActionInput.DruckResult.Empty -> null
                is AtemschutzActionInput.DruckResult.Value -> result.bar
                AtemschutzActionInput.DruckResult.Invalid -> {
                    druck.error = getString(R.string.widget_action_druck_invalid)
                    druck.requestFocus()
                    return
                }
            }
        }
        val zeitpunkt = if (!fields.zeit) null else {
            AtemschutzActionInput.resolveTime(
                text = zeit.text?.toString(),
                prefill = zeitPrefill,
                openedAtMs = openedAt,
                nowMs = System.currentTimeMillis(),
            ) ?: run {
                zeit.error = getString(R.string.widget_action_zeit_invalid)
                zeit.requestFocus()
                return
            }
        }

        val values = JSObject()
        AtemschutzActionInput.values(
            action = action,
            zeitpunktMs = zeitpunkt,
            druck = druckValue,
            amZiel = amZiel.isChecked,
            rueckzug = rueckzug.isChecked,
            bemerkung = bemerkung.text?.toString(),
            auftrag = auftrag.text?.toString(),
            einsatzziel = einsatzziel.text?.toString(),
        ).forEach { (key, value) -> values.put(key, value) }

        val requestId = UUID.randomUUID().toString()
        val request = JSObject()
        request.put("id", requestId)
        request.put("type", WIDGET_TYPE)
        request.put("firecallId", firecallId)
        request.put("action", action.wire)
        request.put("targetId", truppId)
        request.put("values", values)

        submitted = true
        setBusy(true)
        HomeScreenPlugin.bus.dispatch(
            id = requestId,
            deliver = { HomeScreenPlugin.active?.deliverWidgetAction(request) ?: false },
            callbacks = object : WidgetActionBus.Callbacks {
                // Die Antwort kommt über die Plugin-Brücke, nicht zwingend auf
                // dem Main-Thread — Views nur dort anfassen.
                override fun onResult(ok: Boolean, message: String?) = runOnUiThread {
                    showResult(ok, message)
                }

                override fun onFallback() = runOnUiThread {
                    openAppWith(request)
                }
            },
        )
    }

    private fun showResult(ok: Boolean, text: String?) {
        val shown = text?.takeIf { it.isNotBlank() }
            ?: getString(if (ok) R.string.widget_action_saved else R.string.widget_action_failed)
        if (isFinishing || isDestroyed) {
            // Popup schon zu (zurück gedrückt): das Ergebnis trotzdem melden.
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

    /**
     * Keine Antwort binnen des Zeitlimits oder die Web-App hört nicht zu:
     * die App mit dem Auftrag öffnen. Die Web-App führt eine ID nur einmal aus.
     */
    private fun openAppWith(request: JSObject) {
        val app = applicationContext
        app.startActivity(WidgetActionIntents.open(app, WIDGET_TYPE, request.toString()))
        Toast.makeText(app, R.string.widget_action_opening_app, Toast.LENGTH_SHORT).show()
        if (!isFinishing && !isDestroyed) finish()
    }

    private fun setBusy(value: Boolean) {
        busy.visibility = visible(value)
        save.isEnabled = !value
        if (value) message.text = ""
    }

    private fun visible(value: Boolean) = if (value) View.VISIBLE else View.GONE

    private fun titleRes(action: TruppAction): Int = when (action) {
        TruppAction.ABMARSCH -> R.string.widget_action_abmarsch
        TruppAction.DRUCKABFRAGE -> R.string.widget_action_druckabfrage
        TruppAction.RUECKKEHR -> R.string.widget_action_rueckkehr
        TruppAction.BEREIT -> R.string.widget_action_bereit_short
    }

    companion object {
        const val EXTRA_ACTION = "action"
        const val EXTRA_TRUPP_ID = "truppId"
        const val EXTRA_TRUPP_NAME = "truppName"
        const val EXTRA_FIRECALL_ID = "firecallId"

        /** `type` des Auftrags (`WidgetType` in src/common/widgetPush.ts). */
        const val WIDGET_TYPE = "atemschutz"
        private const val CLOSE_DELAY_MS = 900L
    }
}
