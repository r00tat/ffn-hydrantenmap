package at.ffnd.einsatzkarte.homescreen

import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.AbsListView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.ListView
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import at.ffnd.einsatzkarte.R
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.util.UUID

/**
 * Popups am Zusagen-Widget (docs/startbildschirm.md, „Aufträge vom Widget"):
 *
 * - **Person:** Fahrzeug wählen (oder „nicht eingeteilt"), dann die Funktion
 *   (oder „ohne Funktion") → Auftrag `assign`.
 * - **Fahrzeug:** alle Zusagen zum Abhaken; wer auf einem anderen Fahrzeug
 *   sitzt, steht grau mit dessen Namen da und wird beim Abhaken verschoben →
 *   Auftrag `setVehicle` mit den Abgehakten (`personIds`) und allen, die in
 *   der Liste standen (`shownIds`) — abgenommen wird nur, wer zu sehen war.
 *
 * Das Popup erfasst nur die Auswahl; gespeichert wird über die Web-App
 * (`WidgetActionRunner` → `useZusagenWidgetAction`). Grundlage der Listen ist
 * der gespeicherte Stand ([ZusagenWidgetStore]). Zugleich Ziel von
 * „+N weitere" (`kind=open`), das an die Fahrzeugeinteilung weiterreicht.
 */
class ZusagenActionActivity : AppCompatActivity() {

    private lateinit var state: ZusagenWidgetState

    private lateinit var title: TextView
    private lateinit var hint: TextView
    private lateinit var choices: ListView
    private lateinit var message: TextView
    private lateinit var busy: ProgressBar
    private lateinit var save: Button
    private lateinit var cancel: Button

    private var submitted = false

    private val backToVehicles = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if (!submitted) showVehicleChoice(currentPerson ?: return)
        }
    }

    private var currentPerson: ZusagenPerson? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val extras = intent?.extras
        val kind = extras?.getString(EXTRA_KIND).orEmpty()
        val firecallId = extras?.getString(EXTRA_FIRECALL_ID).orEmpty()
        val targetId = extras?.getString(EXTRA_TARGET_ID).orEmpty()
        if (kind != KIND_PERSON && kind != KIND_VEHICLE && kind != KIND_QUICK_ASSIGN) {
            // „+N weitere" oder unbekannt: zur Fahrzeugeinteilung.
            openEinteilung()
            return
        }
        val stored = ZusagenWidgetStore(this).load()
        if (stored == null || !stored.canWrite) {
            openEinteilung()
            return
        }
        if (stored.firecallId != firecallId || targetId.isBlank()) {
            // Der Stand hat inzwischen einen anderen Alarm: neu zeichnen lassen.
            gone()
            return
        }
        state = stored

        setContentView(R.layout.activity_zusagen_action)
        bindViews()
        applyInsets()
        onBackPressedDispatcher.addCallback(this, backToVehicles)

        if (kind == KIND_QUICK_ASSIGN) {
            val person = state.persons.firstOrNull { it.id == targetId } ?: return gone()
            val vehicleId = extras?.getString(EXTRA_VEHICLE_ID).orEmpty()
            val vehicle = state.vehicles.firstOrNull { it.id == vehicleId } ?: return gone()
            showQuickAssign(person, vehicle)
        } else if (kind == KIND_PERSON) {
            val person = state.persons.firstOrNull { it.id == targetId } ?: return gone()
            currentPerson = person
            showVehicleChoice(person)
        } else {
            val index = ZusagenActionInput.vehicleIndex(state, targetId) ?: return gone()
            showChecklist(index)
        }
    }

    private fun bindViews() {
        title = findViewById(R.id.title)
        hint = findViewById(R.id.hint)
        choices = findViewById(R.id.choices)
        message = findViewById(R.id.message)
        busy = findViewById(R.id.busy)
        save = findViewById(R.id.save)
        cancel = findViewById(R.id.cancel)
    }

    /** Wie AtemschutzActionActivity: einrücken, falls das Fenster an die Leisten reicht. */
    private fun applyInsets() {
        val root = findViewById<View>(R.id.action_root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    // --- Person → Fahrzeug → Funktion ---------------------------------------

    private fun showVehicleChoice(person: ZusagenPerson) {
        backToVehicles.isEnabled = false
        title.text = getString(R.string.widget_zusagen_person_title, person.name)
        setHint(person.qualifications)
        val options = ZusagenActionInput.vehicleChoices(state, person)
        val labels = options.map { option ->
            val name = option.name ?: getString(R.string.widget_zusagen_unassigned)
            if (option.current) getString(R.string.widget_zusagen_current, name) else name
        }
        singleChoice(labels, options.indexOfFirst { it.current }) { position ->
            val vehicleId = options[position].vehicleId
            if (vehicleId == ZusagenActionInput.UNASSIGNED || state.functions.isEmpty()) {
                submitAssign(person, vehicleId, null)
            } else {
                showFunctionChoice(person, vehicleId, options[position].name.orEmpty())
            }
        }
        cancel.setText(R.string.widget_action_cancel)
        cancel.setOnClickListener { finish() }
        save.visibility = View.GONE
    }

    private fun showFunctionChoice(person: ZusagenPerson, vehicleId: String, vehicleName: String) {
        backToVehicles.isEnabled = true
        title.text = getString(R.string.widget_zusagen_function_title, person.name, vehicleName)
        setHint(person.qualifications)
        val options = ZusagenActionInput.functionChoices(state)
        // Antippen teilt sofort ein; „Einteilen" übernimmt die Vorwahl (bisherige Funktion oder FM).
        singleChoice(options.map { it.short }, ZusagenActionInput.preselectedFunction(state, person)) { position ->
            submitAssign(person, vehicleId, options[position].functionId)
        }
        cancel.setText(R.string.widget_zusagen_back)
        cancel.setOnClickListener { if (!submitted) showVehicleChoice(person) }
        save.setText(R.string.widget_zusagen_assign)
        save.visibility = View.VISIBLE
        save.setOnClickListener {
            val position = choices.checkedItemPosition
            if (!submitted && position in options.indices) {
                submitAssign(person, vehicleId, options[position].functionId)
            }
        }
    }

    /** Chip am Widget: sofort als FM einteilen, das Popup zeigt nur den Fortschritt. */
    private fun showQuickAssign(person: ZusagenPerson, vehicle: ZusagenVehicle) {
        title.text = getString(R.string.widget_zusagen_quick_title, person.name, vehicle.name)
        setHint(null)
        choices.visibility = View.GONE
        save.visibility = View.GONE
        cancel.setText(R.string.widget_action_cancel)
        cancel.setOnClickListener { finish() }
        val values = JSObject()
        ZusagenActionInput.quickAssignValues(state, vehicle.id).forEach { (key, value) -> values.put(key, value) }
        dispatch(ZusagenActionInput.ACTION_ASSIGN, person.id, values)
    }

    private fun submitAssign(person: ZusagenPerson, vehicleId: String, functionId: String?) {
        if (ZusagenActionInput.isUnchanged(state, person, vehicleId, functionId)) {
            finish()
            return
        }
        val values = JSObject()
        ZusagenActionInput.assignValues(vehicleId, functionId).forEach { (key, value) -> values.put(key, value) }
        dispatch(ZusagenActionInput.ACTION_ASSIGN, person.id, values)
    }

    // --- Fahrzeug → Liste zum Abhaken ---------------------------------------

    private fun showChecklist(vehicleIndex: Int) {
        val vehicle = state.vehicles[vehicleIndex]
        title.text = getString(R.string.widget_zusagen_vehicle_title, vehicle.name)
        setHint(
            listOfNotNull(
                vehicle.summary.takeIf { it.isNotBlank() },
                vehicle.missing?.let { getString(R.string.widget_zusagen_missing, it) },
            ).joinToString(getString(R.string.widget_separator)),
        )
        val entries = ZusagenActionInput.checklist(state, vehicleIndex)
        if (entries.isEmpty()) {
            message.setText(R.string.widget_zusagen_no_persons)
        }
        val labels = entries.map { entry ->
            entry.otherVehicle?.let { getString(R.string.widget_zusagen_on_vehicle, entry.person.name, it) }
                ?: entry.person.name
        }
        choices.choiceMode = AbsListView.CHOICE_MODE_MULTIPLE
        choices.adapter = DimmingAdapter(labels, entries.map { it.otherVehicle != null })
        choices.onItemClickListener = null
        entries.forEachIndexed { index, entry -> choices.setItemChecked(index, entry.checked) }

        cancel.setText(R.string.widget_action_cancel)
        cancel.setOnClickListener { finish() }
        save.setText(R.string.widget_action_save)
        save.visibility = View.VISIBLE
        save.setOnClickListener {
            val checked = entries.indices
                .filter { choices.isItemChecked(it) }
                .map { entries[it].person.id }
                .toSet()
            if (!ZusagenActionInput.checklistChanged(entries, checked)) {
                finish()
                return@setOnClickListener
            }
            val values = JSObject()
            ZusagenActionInput.setVehicleValues(entries, checked).forEach { (key, ids) ->
                val array = JSArray()
                ids.forEach { array.put(it) }
                values.put(key, array)
            }
            dispatch(ZusagenActionInput.ACTION_SET_VEHICLE, vehicle.id, values)
        }
    }

    // --- Gemeinsam -------------------------------------------------------------

    private fun singleChoice(labels: List<String>, checked: Int, onPick: (Int) -> Unit) {
        choices.choiceMode = AbsListView.CHOICE_MODE_SINGLE
        choices.adapter = ArrayAdapter(this, android.R.layout.simple_list_item_single_choice, labels)
        choices.clearChoices()
        if (checked >= 0) choices.setItemChecked(checked, true)
        choices.setOnItemClickListener { _, _, position, _ -> if (!submitted) onPick(position) }
    }

    private fun setHint(text: String?) {
        hint.text = text.orEmpty()
        hint.visibility = if (text.isNullOrBlank()) View.GONE else View.VISIBLE
    }

    private fun dispatch(action: String, targetId: String, values: JSObject) {
        if (submitted) return
        val requestId = UUID.randomUUID().toString()
        val request = JSObject()
        request.put("id", requestId)
        request.put("type", ZusagenActionInput.WIDGET_TYPE)
        request.put("firecallId", state.firecallId)
        request.put("action", action)
        request.put("targetId", targetId)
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

    /** Keine Antwort binnen des Zeitlimits: die App mit dem Auftrag öffnen. */
    private fun openAppWith(request: JSObject) {
        val app = applicationContext
        app.startActivity(WidgetActionIntents.open(app, ZusagenActionInput.WIDGET_TYPE, request.toString()))
        Toast.makeText(app, R.string.widget_action_opening_app, Toast.LENGTH_SHORT).show()
        if (!isFinishing && !isDestroyed) finish()
    }

    private fun setBusy(value: Boolean) {
        busy.visibility = if (value) View.VISIBLE else View.GONE
        save.isEnabled = !value
        choices.isEnabled = !value
        if (value) message.text = ""
    }

    private fun openEinteilung() {
        startActivity(StartIntents.forPath(this, ZusagenWidgetProvider.PATH_EINTEILUNG))
        finish()
    }

    /** Person oder Fahrzeug steht nicht mehr im Stand (neuer Stand dazwischen). */
    private fun gone() {
        Toast.makeText(applicationContext, R.string.widget_zusagen_target_gone, Toast.LENGTH_SHORT).show()
        ZusagenWidgetProvider.renderAll(applicationContext)
        finish()
    }

    /** Liste zum Abhaken: wer auf einem anderen Fahrzeug sitzt, steht grau da. */
    private inner class DimmingAdapter(
        labels: List<String>,
        private val dimmed: List<Boolean>,
    ) : ArrayAdapter<String>(this, android.R.layout.simple_list_item_multiple_choice, labels) {
        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
            super.getView(position, convertView, parent).apply {
                alpha = if (dimmed.getOrElse(position) { false }) DIMMED_ALPHA else 1f
            }
    }

    companion object {
        const val EXTRA_KIND = "kind"
        const val EXTRA_TARGET_ID = "targetId"
        const val EXTRA_FIRECALL_ID = "firecallId"
        const val EXTRA_VEHICLE_ID = "vehicleId"

        const val KIND_PERSON = "person"
        const val KIND_VEHICLE = "vehicle"
        const val KIND_OPEN = "open"
        const val KIND_QUICK_ASSIGN = "quickAssign"

        private const val CLOSE_DELAY_MS = 900L
        private const val DIMMED_ALPHA = 0.55f
    }
}
