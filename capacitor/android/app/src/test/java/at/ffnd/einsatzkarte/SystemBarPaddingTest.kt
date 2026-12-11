package at.ffnd.einsatzkarte

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SystemBarPaddingTest {

    @Test
    fun ownInsetHandlingOnlyBelowAndroid15() {
        // Ab Android 15 (API 35) rückt Capacitors SystemBars-Plugin die
        // WebView selbst ein — doppelt eingerückt wäre der Inhalt zu klein.
        assertTrue(SystemBarPadding.needsOwnInsets(24))
        assertTrue(SystemBarPadding.needsOwnInsets(34))
        assertFalse(SystemBarPadding.needsOwnInsets(35))
        assertFalse(SystemBarPadding.needsOwnInsets(36))
    }

    @Test
    fun padsBySystemBarsWithoutKeyboard() {
        assertArrayEquals(
            intArrayOf(0, 63, 0, 126),
            SystemBarPadding.padding(0, 63, 0, 126, 0, false),
        )
    }

    @Test
    fun keyboardReplacesNavigationBarAtTheBottom() {
        assertArrayEquals(
            intArrayOf(0, 63, 0, 840),
            SystemBarPadding.padding(0, 63, 0, 126, 840, true),
        )
    }

    @Test
    fun keepsSideInsetsInLandscape() {
        assertArrayEquals(
            intArrayOf(90, 63, 126, 0),
            SystemBarPadding.padding(90, 63, 126, 0, 0, false),
        )
    }
}
