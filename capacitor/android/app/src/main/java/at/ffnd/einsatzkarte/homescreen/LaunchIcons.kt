package at.ffnd.einsatzkarte.homescreen

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import androidx.core.content.ContextCompat
import androidx.core.graphics.PathParser
import at.ffnd.einsatzkarte.R

/**
 * Symbole der Menüpunkte im Stil der festen Shortcut-Symbole
 * (`ic_shortcut_*.xml`): weißes Motiv im Blau des App-Icons, Kreis 44 und
 * Motiv 24 in einem Feld von 48.
 *
 * Die Motive sind die Material-Icons des Menüs; die Web-App schickt ihre
 * Pfaddaten (24er-Raster) mit. So braucht ein neuer Menüpunkt kein
 * App-Update für sein Symbol.
 */
object LaunchIcons {

    /** Ersatzmotiv „Open in new“, falls ein Pfad fehlt oder nicht lesbar ist. */
    private const val FALLBACK_PATH =
        "M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.59" +
            "l-9.83 9.83 1.41 1.41L19 6.41V10h2V3z"

    fun bitmap(context: Context, iconPath: String?, sizeDp: Int = 48): Bitmap {
        val size = (sizeDp * context.resources.displayMetrics.density).toInt().coerceAtLeast(1)
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val unit = size / 48f

        val circle = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = ContextCompat.getColor(context, R.color.ic_launcher_background)
        }
        canvas.drawCircle(24 * unit, 24 * unit, 22 * unit, circle)

        val motif = parse(iconPath) ?: parse(FALLBACK_PATH)!!
        motif.transform(
            Matrix().apply {
                setScale(unit, unit)
                postTranslate(12 * unit, 12 * unit)
            },
        )
        canvas.drawPath(motif, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
        return bitmap
    }

    private fun parse(pathData: String?): Path? {
        if (pathData.isNullOrBlank()) return null
        return try {
            PathParser.createPathFromPathData(pathData)
        } catch (_: RuntimeException) {
            null
        }
    }
}
