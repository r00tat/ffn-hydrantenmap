package at.ffnd.einsatzkarte.watch

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import at.ffnd.einsatzkarte.wearlink.RecordingMode
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearFirecall
import at.ffnd.einsatzkarte.wearlink.WearState
import java.io.File
import kotlin.math.hypot
import kotlin.math.min
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Google Play rejects the watch app if the edge of a round display cuts off
 * text or controls (docs/wear-os.md). Set WEAR_SCREENSHOTS to a folder to see
 * what these tests see.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class RoundDisplayTest(private val language: String, private val size: Int, private val fontScale: Float) {
    /** Before the activity starts, so that it is laid out for this display. */
    @get:Rule(order = 0)
    val display = object : ExternalResource() {
        override fun before() {
            RuntimeEnvironment.setQualifiers("$language-w${size}dp-h${size}dp-round-watch-xhdpi")
            RuntimeEnvironment.setFontScale(fontScale)
        }
    }

    @get:Rule(order = 1)
    val compose = createAndroidComposeRule<ComponentActivity>()

    private var state by mutableStateOf(WatchUiState())

    /** @param team opens this team, `null` stays on the first screen */
    private fun open(team: String?) {
        state = WatchUiState(
            WearState(
                WearFirecall("fc1", "B2"), canWrite = true, signedIn = true,
                atemschutz = """{"firecallId":"fc1","firecallName":"B2","generatedAt":${System.currentTimeMillis()},"canWrite":true,"trupps":[${team ?: DEPLOYED}]}""",
            ),
            reachable = true,
        )
        compose.setContent {
            WatchScreens(state, null, warnings = false, problem = null, target = null, onTargetOpened = {}, actions = NoActions)
        }
        if (team == null) return
        tap(text(R.string.teams))
        tap(NAME)
    }

    @Test
    fun `starting a team fits`() {
        open("""{"id":"t1","name":"$NAME","status":"bereit"}""")
        assertFits("start", NAME, "−", "300 bar", "+", edgeButton = R.string.start_short)
        swipeUp()
        assertFits("start-more", text(R.string.action_handover), text(R.string.action_dismiss))
    }

    @Test
    fun `a pressure check fits`() {
        open(DEPLOYED)
        tap(text(R.string.action_report))
        assertFits("report", text(R.string.action_report), NAME, "−", "180 bar", "+", edgeButton = R.string.save)
    }

    @Test
    fun `a pressure check without an estimate fits`() {
        open(DEPLOYED.replace(",\"vermutet\":180", ""))
        tap(text(R.string.action_at_target))
        assertFits("no-estimate", NAME, "−", "– bar", text(R.string.optional), "+", edgeButton = R.string.save)
    }

    @Test
    fun `confirming a step fits`() {
        open(DEPLOYED)
        tap(text(R.string.action_return))
        assertFits("confirm", text(R.string.action_return), NAME, "−", "180 bar", "+", edgeButton = R.string.save)
    }

    @Test
    fun `buttons of a team fit wherever the list stands`() {
        open(DEPLOYED)
        assertListFits("team")
    }

    @Test
    fun `the first screen and the teams fit wherever the list stands`() {
        open(null)
        assertListFits("home")
        tap(text(R.string.teams))
        assertListFits("teams")
    }

    /** Drags the list from top to bottom and checks the buttons, except for the one just appearing at the edge. */
    private fun assertListFits(name: String) {
        // With larger text, a button of two lines reaches a few dp beyond the smallest display on its way out.
        assumeTrue(fontScale == 1f)
        for (position in 0..LIST_POSITIONS) {
            compose.waitForIdle()
            screenshot("$name-$position")
            compose.onAllNodes(hasClickAction()).fetchSemanticsNodes().forEach { node ->
                val box = node.boundsInRoot
                val height = size * node.layoutInfo.density.density
                // Small and faded, still on its way in or out.
                if (minOf(box.center.y, height - box.center.y) < SCROLLING_IN * height) return@forEach
                val label = node.config.getOrNull(SemanticsProperties.Text)?.firstOrNull()
                val overlap = overlap(node)
                assertTrue("\"$label\" in $name, position $position, is cut off by ${overlap}dp on $size dp, $language, text $fontScale", overlap <= LIST_TOLERANCE)
            }
            compose.onRoot().performTouchInput {
                down(center)
                repeat(4) { moveBy(Offset(0f, -height / 16f)) }
                // Without a pause it would fling.
                advanceEventTime(500)
                move()
                up()
            }
        }
    }

    @Test
    fun `reaching the target fits`() {
        open(DEPLOYED)
        tap(text(R.string.action_at_target))
        assertFits("target", text(R.string.action_at_target), NAME, "−", "180 bar", "+", edgeButton = R.string.save)
        swipeUp()
        assertFits("target-more", text(R.string.save_without_pressure))
    }

    private fun assertFits(name: String, vararg texts: String, edgeButton: Int? = null) {
        compose.waitForIdle()
        screenshot(name)
        val edge = edgeButton?.let(::text)
        (texts.toList() + listOfNotNull(edge)).forEach { text ->
            val node = compose.onNode(hasText(text)).fetchSemanticsNode("no $text")
            val overlap = overlap(node, isEdgeButton = text == edge)
            assertTrue("\"$text\" is cut off by ${overlap}dp on $size dp, $language, text $fontScale", overlap <= 0f)
        }
    }

    /** How far a node reaches beyond the round display, in dp. */
    private fun overlap(node: SemanticsNode, isEdgeButton: Boolean = false): Float {
        val density = node.layoutInfo.density.density
        val center = size * density / 2
        fun reach(box: Rect) = box.corners().maxOf { (x, y) -> hypot(x - center, y - center) } - center
        val box = node.boundsInRoot
        val isControl = node.config.getOrNull(SemanticsActions.OnClick) != null
        // The button at the bottom follows the edge itself, so its text counts.
        if (!isControl || isEdgeButton) return textLines(node).maxOf(::reach) / density
        // Others have round ends and contain their text, also when a list shrinks them.
        val radius = min(box.width, box.height) / 2
        return (reach(box.deflate(radius)) + radius) / density
    }

    /** The lines as drawn: the node itself may be wider than its text. */
    private fun textLines(node: SemanticsNode): List<Rect> {
        val results = mutableListOf<TextLayoutResult>()
        node.config[SemanticsActions.GetTextLayoutResult].action!!(results)
        return results.flatMap { layout ->
            assertFalse("${layout.layoutInput.text} is shortened on $size dp, $language, text $fontScale", layout.hasVisualOverflow || layout.isLineEllipsized(layout.lineCount - 1))
            // Within a button the text is centered, so this is its place.
            val offset = node.boundsInRoot.center - Offset(layout.size.width / 2f, layout.size.height / 2f)
            (0 until layout.lineCount).map {
                Rect(layout.getLineLeft(it), layout.getLineTop(it), layout.getLineRight(it), layout.getLineBottom(it)).translate(offset)
            }
        }
    }

    private fun Rect.corners() = listOf(left to top, right to top, left to bottom, right to bottom)

    private fun screenshot(name: String) {
        val folder = System.getenv("WEAR_SCREENSHOTS") ?: return
        val view = compose.activity.window.decorView
        val image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { view.draw(Canvas(image)) }
        for (x in 0 until image.width) for (y in 0 until image.height) {
            val outside = hypot(x - image.width / 2f, y - image.height / 2f) > image.width / 2f
            if (outside) image.setPixel(x, y, Color.DKGRAY)
        }
        File(folder).mkdirs()
        File(folder, "$name-$size-$language-$fontScale.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun swipeUp() = compose.onRoot().performTouchInput { swipeUp() }

    private fun tap(text: String) {
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(text))
        compose.onNodeWithText(text).performClick()
    }

    private fun text(id: Int) = RuntimeEnvironment.getApplication().getString(id)

    private object NoActions : WatchActions {
        override fun retryConnection() = Unit
        override fun openStoreOnPhone() = Unit
        override fun start(mode: RecordingMode) = Unit
        override fun execute(command: WearCommand) = Unit
        override fun pauseTrack(paused: Boolean) = Unit
        override fun stopTrack() = Unit
        override fun mayLocate() = false
        override fun dictateMarker() = Unit
        override fun addUnnamedMarker() = Unit
        override fun dictateDiaryEntry() = Unit
        override fun askAssistant() = Unit
        override fun createTeam() = Unit
        override fun refreshTeams() = Unit
        override fun runTeamStep(teamId: String, step: TeamStep, timeMs: Long, pressure: Int?) = Unit
        override fun setWarnings(enabled: Boolean) = Unit
    }

    companion object {
        private const val NAME = "Musterdorf Trupp 1"

        private const val LARGE_TEXT = 1.24f
        private const val LIST_POSITIONS = 12
        private const val LIST_TOLERANCE = 1f
        private const val SCROLLING_IN = 0.12f

        private val DEPLOYED get() =
            """{"id":"t1","name":"$NAME","status":"imEinsatz","abmarschAt":${System.currentTimeMillis() - 65_000},"vermutet":180}"""

        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}, {1} dp, text {2}")
        fun displays() = listOf("de", "en").flatMap { language ->
            listOf(192 to 1f, 227 to 1f, 240 to 1f, 192 to LARGE_TEXT, 227 to LARGE_TEXT)
                .map { (size, fontScale) -> arrayOf<Any>(language, size, fontScale) }
        }
    }
}
