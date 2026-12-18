package at.ffnd.einsatzkarte.homescreen

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import at.ffnd.einsatzkarte.R

/**
 * Einstellungen eines Atemschutz-Widgets: derzeit nur, ob der
 * Fortschrittsbalken je Trupp erscheint. Optional (`configuration_optional`):
 * Ab Android 12 öffnet sie sich nicht beim Ablegen, sondern über „Widget
 * anpassen"; darunter beim Ablegen.
 *
 * Randlos wie [QuickLaunchConfigActivity], mit Abstand zu Statusleiste,
 * Navigationsleiste und Kamera-Aussparung.
 */
class AtemschutzConfigActivity : AppCompatActivity() {

    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(Activity.RESULT_CANCELED)
        appWidgetId = intent?.extras?.getInt(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID,
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }
        enableEdgeToEdge()
        val store = AtemschutzWidgetStore(this)

        val heading = TextView(this).apply {
            text = getString(R.string.widget_atemschutz_config_title)
            setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Title)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setPadding(dp(20), dp(16), dp(20), dp(8))
        }
        val progress = SwitchCompat(this).apply {
            text = getString(R.string.widget_atemschutz_progress)
            isChecked = store.showProgress(appWidgetId)
            setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Subhead)
            minHeight = dp(56)
            setPadding(dp(20), dp(8), dp(20), dp(8))
        }
        val hint = TextView(this).apply {
            text = getString(R.string.widget_atemschutz_progress_hint)
            setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Caption)
            setPadding(dp(20), 0, dp(20), dp(16))
        }
        val done = Button(this).apply {
            text = getString(R.string.widget_atemschutz_done)
            setOnClickListener { finishWith(store, progress.isChecked) }
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(heading)
            addView(progress)
            addView(hint)
            addView(
                done,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    gravity = Gravity.END
                    marginEnd = dp(20)
                },
            )
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
    }

    private fun finishWith(store: AtemschutzWidgetStore, showProgress: Boolean) {
        store.setShowProgress(appWidgetId, showProgress)
        AtemschutzWidgetProvider.renderAll(this)
        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId),
        )
        finish()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
