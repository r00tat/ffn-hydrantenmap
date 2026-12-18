package at.ffnd.einsatzkarte.homescreen

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import at.ffnd.einsatzkarte.R

/**
 * Wählt beim Ablegen eines Schnellstart-Widgets das Ziel. Eine schlichte
 * Liste in Code statt eines Layouts: sechs Zeilen mit Symbol und Namen.
 *
 * Randlos wie MainActivity (targetSdk ≥ 35 zeichnet ohnehin unter die
 * Systemleisten). Deshalb ohne ActionBar, mit eigenem Titel, und der Inhalt
 * rückt um Statusleiste, Navigationsleiste und Kamera-Aussparung ein —
 * sonst lagen die ersten Zeilen unter den Leisten.
 *
 * Bricht der Benutzer ab, bleibt das Ergebnis `RESULT_CANCELED` — der
 * Launcher entfernt das Widget dann wieder.
 */
class QuickLaunchConfigActivity : AppCompatActivity() {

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

        val heading = TextView(this).apply {
            text = getString(R.string.widget_quick_launch_config_title)
            setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Title)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setPadding(dp(20), dp(16), dp(20), dp(8))
        }
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(8), 0, dp(8))
        }
        LaunchTarget.ALL.forEach { target -> list.addView(row(target)) }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(heading)
            addView(
                ScrollView(this@QuickLaunchConfigActivity).apply { addView(list) },
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f),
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

    private fun row(target: LaunchTarget): TextView = TextView(this).apply {
        text = getString(target.labelRes)
        // Primäre Textfarbe des Themes (hell/dunkel); ein nacktes TextView
        // nähme die blasse sekundäre.
        setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Subhead)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(64)
        setPadding(dp(20), dp(8), dp(20), dp(8))
        compoundDrawablePadding = dp(20)
        setCompoundDrawablesRelativeWithIntrinsicBounds(target.iconRes, 0, 0, 0)
        val outValue = TypedValue()
        context.theme.resolveAttribute(android.R.attr.selectableItemBackground, outValue, true)
        setBackgroundResource(outValue.resourceId)
        setOnClickListener { choose(target) }
    }

    private fun choose(target: LaunchTarget) {
        QuickLaunchWidgetProvider.saveTarget(this, appWidgetId, target)
        QuickLaunchWidgetProvider.render(this, AppWidgetManager.getInstance(this), appWidgetId)
        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId),
        )
        finish()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
