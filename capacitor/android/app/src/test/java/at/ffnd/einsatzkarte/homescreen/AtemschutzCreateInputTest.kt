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
        val values = AtemschutzCreateInput.values(
            truppName = " Trupp 3 ",
            feuerwehr = " FF Muster ",
            names = listOf(" Max Muster ", "", "  "),
            einheit = " ",
        )
        assertEquals(
            mapOf("truppName" to "Trupp 3", "feuerwehr" to "FF Muster", "mitglieder" to listOf("Max Muster")),
            values,
        )
    }

    @Test
    fun nothingIsMandatory() {
        assertEquals(emptyMap<String, Any>(), AtemschutzCreateInput.values(null, " ", listOf(" ", "", null), ""))
        assertEquals(mapOf("entsendetAn" to "TLF"), AtemschutzCreateInput.values("", null, emptyList(), " TLF "))
    }

    @Test
    fun defaultFeuerwehrIsTheFirstHint() {
        assertEquals("FF Muster", AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints(feuerwehren = listOf("FF Muster", "FF B"))))
        assertNull(AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints()))
    }
}
