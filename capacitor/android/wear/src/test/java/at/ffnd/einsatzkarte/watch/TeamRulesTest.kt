package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetState
import at.ffnd.einsatzkarte.homescreen.AtemschutzWidgetTrupp
import at.ffnd.einsatzkarte.homescreen.TruppStatus
import at.ffnd.einsatzkarte.homescreen.WidgetColor
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TeamRulesTest {
    private val team = AtemschutzWidgetTrupp(
        id = "t1", name = "Trupp 1", status = TruppStatus.IM_EINSATZ,
        achtungAt = 100, kritischAt = 200, rueckzugAt = 300,
    )

    private fun teams(vararg list: AtemschutzWidgetTrupp) =
        AtemschutzWidgetState("fc1", "B2", 0L, canWrite = true, more = 0, trupps = list.toList())

    @Test
    fun `finds the team that has to retreat first`() {
        val sooner = team.copy(id = "t2", rueckzugAt = 250)
        val retreating = team.copy(id = "t3", rueckzugAt = 10, rueckzugSeit = 5)
        val returned = team.copy(id = "t4", rueckzugAt = 10, status = TruppStatus.ZURUECK)
        assertEquals("t2", mostUrgent(teams(team, sooner, retreating, returned))?.id)
        assertNull(mostUrgent(teams(retreating)))
        assertNull(mostUrgent(null))
    }

    @Test
    fun `warns once per color`() {
        val calm = checkWarnings(teams(team), emptyMap(), 50)
        assertTrue(calm.warnings.isEmpty())
        val first = checkWarnings(teams(team), calm.colors, 100)
        assertEquals(listOf(WidgetColor.ACHTUNG), first.warnings.map { it.color })
        assertTrue(checkWarnings(teams(team), first.colors, 150).warnings.isEmpty())
        // A late alarm skips a color, but not the warning.
        val late = checkWarnings(teams(team), first.colors, 400)
        assertEquals(listOf(WidgetColor.UEBERSCHRITTEN), late.warnings.map { it.color })
    }

    @Test
    fun `warns again after a new pressure and not during the retreat`() {
        val warned = mapOf("t1" to WidgetColor.KRITISCH)
        val relaxed = checkWarnings(teams(team.copy(achtungAt = 500, kritischAt = 600, rueckzugAt = 700)), warned, 400)
        assertTrue(relaxed.colors.isEmpty())
        assertEquals(1, checkWarnings(teams(team), relaxed.colors, 250).warnings.size)
        assertTrue(checkWarnings(teams(team.copy(rueckzugSeit = 1)), emptyMap(), 400).warnings.isEmpty())
    }

    @Test
    fun `takes the estimate only as the start of the dial`() {
        val running = team.copy(vermutet = 218, barProMin = 10.0)
        assertEquals(210, suggestedPressure(running, 0L, 0L))
        assertEquals(190, suggestedPressure(running, 0L, 120_000L))
        assertEquals(300, suggestedPressure(team, 0L, 0L))
        assertEquals(210, stepPressure(null, 210, up = true))
        assertEquals(220, stepPressure(210, 210, up = true))
        assertEquals(0, stepPressure(0, 210, up = false))
        assertEquals(400, stepPressure(400, 210, up = true))
    }

    @Test
    fun `builds the requests`() {
        fun request(step: TeamStep, pressure: Int? = null) =
            JSONObject(String(teamRequest("r1", "fc1", "t1", step, 0L, pressure)))
        val arrival = request(TeamStep.AT_TARGET, 180)
        assertEquals("druckabfrage", arrival.getString("action"))
        assertEquals(180, arrival.getJSONObject("values").getInt("druck"))
        assertTrue(arrival.getJSONObject("values").getBoolean("amZiel"))
        assertEquals("1970-01-01T00:00:00.000Z", arrival.getJSONObject("values").getString("zeitpunkt"))
        val pause = request(TeamStep.PAUSE).getJSONObject("values")
        assertEquals("start", pause.getString("pause"))
        assertFalse(pause.has("druck"))
        assertEquals("ende", request(TeamStep.RESUME).getJSONObject("values").getString("pause"))
        assertEquals("beenden", request(TeamStep.END).getString("action"))
        assertEquals("assp", request(TeamStep.HANDOVER).getString("action"))
        val create = JSONObject(String(newTeamRequest("r1", "fc1")))
        assertEquals("anlegen", create.getString("action"))
        assertTrue(create.getJSONObject("values").getBoolean("quick"))
    }

    @Test
    fun `offers what fits the state of the team`() {
        fun steps(t: AtemschutzWidgetTrupp) = stepsFor(t, canWrite = true)
        assertEquals(listOf(TeamStep.START, TeamStep.END), steps(team.copy(status = TruppStatus.BEREIT, atAssp = true)))
        assertEquals(
            listOf(TeamStep.START, TeamStep.HANDOVER, TeamStep.END),
            steps(team.copy(status = TruppStatus.ZUGETEILT)),
        )
        assertEquals(
            listOf(TeamStep.REPORT, TeamStep.AT_TARGET, TeamStep.RETREAT, TeamStep.PAUSE, TeamStep.RETURN),
            steps(team),
        )
        assertEquals(
            listOf(TeamStep.RESUME, TeamStep.REPORT, TeamStep.RETREAT, TeamStep.RETURN),
            steps(team.copy(amZielSeit = 1, pausiertSeit = 2)),
        )
        assertEquals(listOf(TeamStep.REPORT, TeamStep.RETURN), steps(team.copy(rueckzugSeit = 1)))
        assertEquals(listOf(TeamStep.READY, TeamStep.HANDOVER, TeamStep.END), steps(team.copy(status = TruppStatus.ZURUECK)))
        assertTrue(stepsFor(team, canWrite = false).isEmpty())
    }

    @Test
    fun `shows a saved step until the phone reports something new`() {
        val ready = AtemschutzWidgetTrupp("t1", "Trupp 1", TruppStatus.BEREIT)
        val started = afterStep(ready, TeamStep.START, 50, 280)!!
        val change = TeamChange("fc1", "t1", ready, started)
        val shown = withChanges(teams(ready), "fc1", listOf(change))!!.trupps.single()
        assertEquals(TruppStatus.IM_EINSATZ, shown.status)
        assertEquals(280, shown.druck)
        // The phone knows more by now, for example the time to retreat.
        assertEquals(team, withChanges(teams(team), "fc1", listOf(change))!!.trupps.single())
        assertEquals(ready, withChanges(teams(ready), "fc2", listOf(change))!!.trupps.single())
        // Only recalculated, nothing has happened.
        val paused = afterStep(team, TeamStep.PAUSE, 60, null)!!
        val again = team.copy(vermutet = 200, fortschritt = 5)
        assertEquals(60L, withChanges(teams(again), "fc1", listOf(TeamChange("fc1", "t1", team, paused)))!!.trupps.single().pausiertSeit)
    }

    @Test
    fun `shows a new team without data of the phone and removes a finished one`() {
        val created = AtemschutzWidgetTrupp("n1", "", TruppStatus.BEREIT)
        val change = TeamChange("fc1", "n1", null, created)
        assertEquals(listOf(created), withChanges(null, "fc1", listOf(change))!!.trupps)
        assertEquals(listOf("t1", "n1"), withChanges(teams(team), "fc1", listOf(change))!!.trupps.map { it.id })
        assertTrue(withChanges(teams(team), "fc1", listOf(TeamChange("fc1", "t1", team, null)))!!.trupps.isEmpty())
        assertNull(withChanges(null, "fc1", emptyList()))
    }

    @Test
    fun `turns the crown in steps and keeps the rest`() {
        assertEquals(CrownTurn(0, 30f), turnCrown(0f, 30f))
        assertEquals(CrownTurn(1, 12f), turnCrown(30f, 30f))
        assertEquals(CrownTurn(-2, -4f), turnCrown(0f, -100f))
    }

    @Test
    fun `formats durations`() {
        assertEquals("4:05", minutesText(245_000))
        assertEquals("0:09", minutesText(-9_500))
    }
}
