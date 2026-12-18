package at.ffnd.einsatzkarte.homescreen

import at.ffnd.einsatzkarte.homescreen.AtemschutzActionInput.DruckResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class AtemschutzActionInputTest {

    private val vienna = TimeZone.getTimeZone("Europe/Vienna")

    private fun at(year: Int, month: Int, day: Int, hour: Int, minute: Int, second: Int = 0): Long =
        Calendar.getInstance(vienna).apply {
            clear()
            set(year, month - 1, day, hour, minute, second)
        }.timeInMillis

    @Test
    fun druckEmptyOrZeroToFourHundred() {
        assertEquals(DruckResult.Empty, AtemschutzActionInput.parseDruck(""))
        assertEquals(DruckResult.Empty, AtemschutzActionInput.parseDruck("  "))
        assertEquals(DruckResult.Empty, AtemschutzActionInput.parseDruck(null))
        assertEquals(DruckResult.Value(0), AtemschutzActionInput.parseDruck("0"))
        assertEquals(DruckResult.Value(300), AtemschutzActionInput.parseDruck(" 300 "))
        assertEquals(DruckResult.Value(400), AtemschutzActionInput.parseDruck("400"))
        assertEquals(DruckResult.Invalid, AtemschutzActionInput.parseDruck("401"))
        assertEquals(DruckResult.Invalid, AtemschutzActionInput.parseDruck("-1"))
        assertEquals(DruckResult.Invalid, AtemschutzActionInput.parseDruck("2x0"))
    }

    @Test
    fun unchangedPrefillKeepsTheMomentThePopupOpened() {
        val opened = at(2026, 12, 18, 10, 38, 27)
        val prefill = AtemschutzActionInput.formatTime(opened, vienna)
        assertEquals("10:38", prefill)
        assertEquals(
            opened,
            AtemschutzActionInput.resolveTime("10:38", prefill, opened, opened + 30_000, vienna),
        )
    }

    @Test
    fun editedTimeCountsForToday() {
        val now = at(2026, 12, 18, 10, 38, 27)
        assertEquals(
            at(2026, 12, 18, 10, 30),
            AtemschutzActionInput.resolveTime("10:30", "10:38", now, now, vienna),
        )
        assertEquals(
            at(2026, 12, 18, 9, 5),
            AtemschutzActionInput.resolveTime("905", "10:38", now, now, vienna),
        )
        // bis 5 min in der Zukunft bleibt heute
        assertEquals(
            at(2026, 12, 18, 10, 43),
            AtemschutzActionInput.resolveTime("10.43", "10:38", now, now, vienna),
        )
    }

    @Test
    fun timeMoreThanFiveMinutesAheadIsYesterday() {
        val now = at(2026, 12, 18, 0, 10)
        assertEquals(
            at(2026, 12, 17, 23, 55),
            AtemschutzActionInput.resolveTime("23:55", "00:10", now, now, vienna),
        )
    }

    @Test
    fun unreadableTimeIsNull() {
        val now = at(2026, 12, 18, 10, 0)
        assertNull(AtemschutzActionInput.resolveTime("25:00", "10:00", now, now, vienna))
        assertNull(AtemschutzActionInput.resolveTime("10:61", "10:00", now, now, vienna))
        assertNull(AtemschutzActionInput.resolveTime("abc", "10:00", now, now, vienna))
        assertNull(AtemschutzActionInput.resolveTime("", "10:00", now, now, vienna))
    }

    @Test
    fun isoInUtc() {
        assertEquals("2026-12-18T09:38:27.000Z", AtemschutzActionInput.toIsoUtc(at(2026, 12, 18, 10, 38, 27)))
    }

    @Test
    fun fieldsPerAction() {
        val abmarsch = AtemschutzActionInput.fieldsFor(TruppAction.ABMARSCH)
        assertTrue(abmarsch.zeit && abmarsch.druck && abmarsch.auftrag && abmarsch.einsatzziel)
        assertFalse(abmarsch.amZiel || abmarsch.rueckzug || abmarsch.bemerkung)

        val druck = AtemschutzActionInput.fieldsFor(TruppAction.DRUCKABFRAGE)
        assertTrue(druck.zeit && druck.druck && druck.amZiel && druck.rueckzug && druck.bemerkung)
        assertFalse(druck.auftrag || druck.einsatzziel)

        val rueckkehr = AtemschutzActionInput.fieldsFor(TruppAction.RUECKKEHR)
        assertTrue(rueckkehr.zeit && rueckkehr.druck)
        assertFalse(rueckkehr.amZiel || rueckkehr.rueckzug || rueckkehr.bemerkung || rueckkehr.auftrag)

        val bereit = AtemschutzActionInput.fieldsFor(TruppAction.BEREIT)
        assertEquals(AtemschutzActionInput.Fields(false, false, false, false, false, false, false), bereit)
    }

    @Test
    fun valuesContainOnlyVisibleFilledFields() {
        val ms = at(2026, 12, 18, 10, 38, 27)
        assertEquals(
            mapOf(
                "zeitpunkt" to "2026-12-18T09:38:27.000Z",
                "druck" to 180,
                "amZiel" to true,
                "bemerkung" to "Tür offen",
            ),
            AtemschutzActionInput.values(
                TruppAction.DRUCKABFRAGE, ms, 180, amZiel = true, rueckzug = false,
                bemerkung = " Tür offen ", auftrag = "ignoriert", einsatzziel = "",
            ),
        )
        assertEquals(
            mapOf("zeitpunkt" to "2026-12-18T09:38:27.000Z", "druck" to 300, "auftrag" to "Innenangriff"),
            AtemschutzActionInput.values(
                TruppAction.ABMARSCH, ms, 300, amZiel = true, rueckzug = true,
                bemerkung = "x", auftrag = "Innenangriff", einsatzziel = "  ",
            ),
        )
        assertEquals(
            emptyMap<String, Any>(),
            AtemschutzActionInput.values(TruppAction.BEREIT, ms, 100, true, true, "x", "y", "z"),
        )
    }
}
