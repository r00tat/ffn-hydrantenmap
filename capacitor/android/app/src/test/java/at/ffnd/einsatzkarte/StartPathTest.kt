package at.ffnd.einsatzkarte

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StartPathTest {

    @Test
    fun appendsThePathToTheServerOrigin() {
        assertEquals(
            "https://einsatz.ffnd.at/einteilung",
            StartPath.resolve("https://einsatz.ffnd.at", "/einteilung")
        )
    }

    @Test
    fun replacesAnyPathOfTheServerUrl() {
        // Ein Override mit Pfad oder abschließendem Schrägstrich darf nicht
        // zu ".../einteilung" hinter einem fremden Pfad führen.
        assertEquals(
            "https://192-168-1-226.nip.io:3000/einteilung",
            StartPath.resolve("https://192-168-1-226.nip.io:3000/irgendwo/", "/einteilung")
        )
    }

    @Test
    fun ignoresMissingOrForeignPaths() {
        assertNull(StartPath.resolve("https://einsatz.ffnd.at", null))
        assertNull(StartPath.resolve("https://einsatz.ffnd.at", ""))
        assertNull(StartPath.resolve("https://einsatz.ffnd.at", "einteilung"))
        // Ein Pfad mit zwei Schrägstrichen wäre eine fremde Adresse.
        assertNull(StartPath.resolve("https://einsatz.ffnd.at", "//evil.example/x"))
        assertNull(StartPath.resolve("https://einsatz.ffnd.at", "/\\evil.example"))
    }

    @Test
    fun ignoresAnInvalidServerUrl() {
        assertNull(StartPath.resolve(null, "/einteilung"))
        assertNull(StartPath.resolve("not a url", "/einteilung"))
    }
}
