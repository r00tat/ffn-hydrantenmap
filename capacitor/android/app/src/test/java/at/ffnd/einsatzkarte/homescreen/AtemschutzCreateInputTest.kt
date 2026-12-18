package at.ffnd.einsatzkarte.homescreen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AtemschutzCreateInputTest {

    @Test
    fun parsesHints() {
        val hints = AtemschutzCreateInput.parseHints(
            """{"names":["Max Muster","Eva Beispiel"],"feuerwehren":["FF Muster"],"einheiten":["TLF"],"einheit":"TLF"}""",
        )
        assertEquals(listOf("Max Muster", "Eva Beispiel"), hints.names)
        assertEquals(listOf("FF Muster"), hints.feuerwehren)
        assertEquals(listOf("TLF"), hints.einheiten)
        assertEquals("TLF", hints.einheit)
    }

    @Test
    fun missingOrBrokenHintsAreEmpty() {
        assertEquals(AtemschutzHints(), AtemschutzCreateInput.parseHints(null))
        assertEquals(AtemschutzHints(), AtemschutzCreateInput.parseHints("{kaputt"))
    }

    @Test
    fun valuesTrimAndDropEmptyNames() {
        val result = AtemschutzCreateInput.values(
            truppName = " Trupp 3 ",
            feuerwehr = " FF Muster ",
            names = listOf(" Max Muster ", "", "  "),
            einheit = " ",
        )
        assertEquals(
            AtemschutzCreateInput.Result.Ok(
                mapOf("truppName" to "Trupp 3", "feuerwehr" to "FF Muster", "mitglieder" to listOf("Max Muster")),
            ),
            result,
        )
    }

    @Test
    fun requiresFeuerwehrAndOneName() {
        assertEquals(
            AtemschutzCreateInput.Result.MissingFeuerwehr,
            AtemschutzCreateInput.values(null, " ", listOf("Max"), null),
        )
        assertEquals(
            AtemschutzCreateInput.Result.MissingNames,
            AtemschutzCreateInput.values(null, "FF", listOf(" ", ""), null),
        )
    }

    @Test
    fun defaultFeuerwehrIsTheFirstHint() {
        assertEquals("FF Muster", AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints(feuerwehren = listOf("FF Muster", "FF B"))))
        assertNull(AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints()))
    }
}
