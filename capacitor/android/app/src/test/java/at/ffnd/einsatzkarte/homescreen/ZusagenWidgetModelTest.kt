package at.ffnd.einsatzkarte.homescreen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ZusagenWidgetModelTest {

    private val now = 1_800_000_000_000L
    private val min = 60_000L

    /** Stand wie `buildZusagenWidgetState` der TS-Seite. */
    private val fullJson = """
        {
          "firecallId": "call1",
          "firecallName": "Brand Musterstraße",
          "alarmAt": ${now - 5 * min},
          "generatedAt": $now,
          "canWrite": true,
          "proposeLabel": "auffuellen",
          "vehicles": [
            { "id": "rlf", "name": "RLF", "summary": "5/9 MA ATS×2", "missing": "GK" },
            { "id": "klf", "name": "KLF", "summary": "1:2" },
            { "name": "ohne ID" }
          ],
          "persons": [
            { "id": "p1", "name": "Muster Max", "v": 0, "f": "MA", "q": "MA ATS" },
            { "id": "p2", "name": "Beispiel Eva", "v": 1, "q": "ATSL" },
            { "id": "p3", "name": "Test Tom", "q": "GK, ATS" },
            { "id": "p4", "name": "Probe Paul", "v": 7 },
            { "name": "ohne ID" }
          ],
          "functions": [ { "id": "Maschinist", "short": "MA" }, { "id": "Gruppenkommandant", "short": "GK" } ],
          "more": 3
        }
    """.trimIndent()

    private fun state(
        firecallId: String = "call1",
        alarmAt: Long = now - 5 * min,
        generatedAt: Long = now,
    ) = ZusagenWidgetState(
        firecallId = firecallId,
        firecallName = "Brand",
        alarmAt = alarmAt,
        generatedAt = generatedAt,
        canWrite = true,
        proposeLabel = ProposeLabel.VORSCHLAG,
        vehicles = emptyList(),
        persons = emptyList(),
        functions = emptyList(),
        more = 0,
    )

    @Test
    fun parsesFullState() {
        val parsed = ZusagenWidgetModel.parse(fullJson)
        assertNotNull(parsed)
        parsed!!
        assertEquals("call1", parsed.firecallId)
        assertEquals("Brand Musterstraße", parsed.firecallName)
        assertEquals(now - 5 * min, parsed.alarmAt)
        assertEquals(now, parsed.generatedAt)
        assertTrue(parsed.canWrite)
        assertEquals(ProposeLabel.AUFFUELLEN, parsed.proposeLabel)
        assertEquals(listOf("rlf", "klf"), parsed.vehicles.map { it.id })
        assertEquals("GK", parsed.vehicles[0].missing)
        assertNull(parsed.vehicles[1].missing)
        assertEquals(listOf("p1", "p2", "p3", "p4"), parsed.persons.map { it.id })
        assertEquals(0, parsed.persons[0].vehicle)
        assertEquals("MA", parsed.persons[0].function)
        assertNull(parsed.persons[2].vehicle)
        assertEquals(3, parsed.more)
        assertEquals(listOf("MA", "GK"), parsed.functions.map { it.short })
    }

    @Test
    fun vehicleIndexOutOfRangeCountsAsUnassigned() {
        val parsed = ZusagenWidgetModel.parse(fullJson)!!
        assertNull(parsed.persons.first { it.id == "p4" }.vehicle)
    }

    @Test
    fun optionalFieldsAbsent() {
        val parsed = ZusagenWidgetModel.parse(
            """{"firecallId":"c","firecallName":"X","alarmAt":1,"generatedAt":2,"canWrite":false,
               "vehicles":[],"persons":[{"id":"p","name":"N"}],"functions":[],"more":0}""",
        )!!
        assertNull(parsed.proposeLabel)
        assertFalse(parsed.canWrite)
        assertNull(parsed.persons[0].function)
        assertNull(parsed.persons[0].qualifications)
    }

    @Test
    fun emptyFirecallIdMeansNoAlarm() {
        val parsed = ZusagenWidgetModel.parse(
            """{"firecallId":"","firecallName":"","alarmAt":0,"generatedAt":$now,"canWrite":false,
               "vehicles":[],"persons":[],"functions":[],"more":0}""",
        )
        assertNotNull(parsed)
        assertFalse(parsed!!.hasAlarm)
        assertTrue(ZusagenWidgetModel.rows(parsed).isEmpty())
    }

    @Test
    fun brokenJsonOrMissingFirecallIsNull() {
        assertNull(ZusagenWidgetModel.parse("{nope"))
        assertNull(ZusagenWidgetModel.parse(""))
        assertNull(ZusagenWidgetModel.parse(null))
        assertNull(ZusagenWidgetModel.parse("""{"firecallName":"X"}"""))
    }

    @Test
    fun countsZusagenAtsAndAssigned() {
        val counts = ZusagenWidgetModel.counts(ZusagenWidgetModel.parse(fullJson)!!)
        // 4 Personen + 3 weggelassene; ATS nur als eigenes Kürzel (nicht ATSL).
        assertEquals(ZusagenCounts(zusagen = 7, ats = 2, assigned = 2), counts)
    }

    @Test
    fun rowsVehiclesFirstThenUnassigned() {
        val rows = ZusagenWidgetModel.rows(ZusagenWidgetModel.parse(fullJson)!!)
        assertEquals(6, rows.size)
        val rlf = rows[0] as ZusagenRow.Vehicle
        assertEquals("rlf", rlf.vehicle.id)
        assertEquals(listOf("p1"), rlf.crew.map { it.id })
        assertEquals(listOf("p2"), (rows[1] as ZusagenRow.Vehicle).crew.map { it.id })
        assertEquals(ZusagenRow.UnassignedHeader(5), rows[2])
        assertEquals("p3", (rows[3] as ZusagenRow.Person).person.id)
        assertEquals("p4", (rows[4] as ZusagenRow.Person).person.id)
        assertEquals(ZusagenRow.More(3), rows[5])
    }

    @Test
    fun elapsedCountsOnlyWithinOneDay() {
        assertTrue(ZusagenWidgetModel.countsElapsed(state(alarmAt = now - 24 * 60 * min), now))
        assertFalse(ZusagenWidgetModel.countsElapsed(state(alarmAt = now - 24 * 60 * min - 1), now))
        assertFalse(ZusagenWidgetModel.countsElapsed(state(alarmAt = 0), now))
    }

    @Test
    fun staleAfterTwoMinutesDuringChain() {
        val s = state(alarmAt = now - 5 * min, generatedAt = now)
        assertFalse(ZusagenWidgetModel.isStale(s, now + 1 * min))
        assertTrue(ZusagenWidgetModel.isStale(s, now + 2 * min))
    }

    @Test
    fun staleAfterFifteenMinutesAfterChain() {
        val s = state(alarmAt = now - 30 * min, generatedAt = now)
        assertFalse(ZusagenWidgetModel.isStale(s, now + 10 * min))
        assertTrue(ZusagenWidgetModel.isStale(s, now + 15 * min))
    }

    @Test
    fun nextRenderAtTwoMinutesThenChainEndThenFifteen() {
        val s = state(alarmAt = now - 5 * min, generatedAt = now)
        assertEquals(now + 2 * min, ZusagenWidgetModel.nextRender(s, now))
        assertEquals(now + 15 * min, ZusagenWidgetModel.nextRender(s, now + 2 * min))
        // Ende der Kette (alarmAt + 20 min = now + 15 min) fällt mit 15 min zusammen.
        assertNull(ZusagenWidgetModel.nextRender(s, now + 15 * min))

        val late = state(alarmAt = now - 19 * min, generatedAt = now)
        // 2 min lägen nach dem Ende der Kette: dann zählt das Ende.
        assertEquals(now + 1 * min, ZusagenWidgetModel.nextRender(late, now))
    }

    @Test
    fun pushOrderingSameFirecall() {
        val current = state(generatedAt = now)
        assertFalse(ZusagenWidgetModel.acceptsPush(current, state(generatedAt = now - 1)))
        assertTrue(ZusagenWidgetModel.acceptsPush(current, state(generatedAt = now + 1)))
        assertTrue(ZusagenWidgetModel.acceptsPush(null, state()))
    }

    @Test
    fun pushOfNewerAlarmReplacesOlderAlarm() {
        val current = state(firecallId = "old", alarmAt = now - 10 * min, generatedAt = now)
        assertTrue(
            ZusagenWidgetModel.acceptsPush(current, state(firecallId = "new", alarmAt = now - min, generatedAt = now - 1)),
        )
        // Eine weiterlaufende Kette des älteren Alarms verdrängt den neuen nicht.
        val newer = state(firecallId = "new", alarmAt = now - min, generatedAt = now)
        assertFalse(
            ZusagenWidgetModel.acceptsPush(newer, state(firecallId = "old", alarmAt = now - 10 * min, generatedAt = now + 5)),
        )
    }

    @Test
    fun pushOfNoAlarm() {
        val current = state(generatedAt = now)
        assertTrue(ZusagenWidgetModel.acceptsPush(current, state(firecallId = "", alarmAt = 0, generatedAt = now + 1)))
        assertFalse(ZusagenWidgetModel.acceptsPush(current, state(firecallId = "", alarmAt = 0, generatedAt = now - 1)))
        val empty = state(firecallId = "", alarmAt = 0, generatedAt = now)
        assertTrue(ZusagenWidgetModel.acceptsPush(empty, state(generatedAt = now - 10 * min)))
    }

    @Test
    fun revokedClearsMatchingFirecall() {
        val current = state(firecallId = "call1")
        assertTrue(ZusagenWidgetModel.revokes(current, "call1"))
        assertTrue(ZusagenWidgetModel.revokes(current, ""))
        assertFalse(ZusagenWidgetModel.revokes(current, "other"))
        assertTrue(ZusagenWidgetModel.revokes(null, "other"))
        assertTrue(ZusagenWidgetModel.revokes(state(firecallId = ""), "other"))
    }

    @Test
    fun atsMatchesWholeShortOnly() {
        fun p(q: String?) = ZusagenPerson("p", "N", qualifications = q)
        assertTrue(ZusagenWidgetModel.isAts(p("ATS")))
        assertTrue(ZusagenWidgetModel.isAts(p("MA · ats")))
        assertFalse(ZusagenWidgetModel.isAts(p("ATSL")))
        assertFalse(ZusagenWidgetModel.isAts(p(null)))
    }
}
