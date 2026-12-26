package at.ffnd.einsatzkarte.homescreen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AtemschutzWidgetModelTest {

    private val now = 1_800_000_000_000L
    private val min = 60_000L

    /** Stand wie `buildAtemschutzWidgetState` (src/common/atemschutzWidget.ts). */
    private val fullJson = """
        {
          "firecallId": "call1",
          "firecallName": "Brand Musterstraße",
          "generatedAt": $now,
          "canWrite": true,
          "more": 2,
          "trupps": [
            {
              "id": "t1", "name": "FF Muster Trupp 1", "status": "imEinsatz",
              "abmarschAt": ${now - 10 * min}, "rueckzugAt": ${now + 14 * min},
              "achtungAt": ${now + 6 * min}, "kritischAt": ${now + 11 * min},
              "dringlichkeit": "ok", "druck": 280, "druckAt": ${now - 2 * min},
              "vermutet": 265, "barProMin": 7.5, "ziel": "OG 2", "fortschritt": 35
            },
            { "id": "t2", "name": "FF Muster Trupp 2", "status": "bereit", "druck": 300 },
            { "id": "t3", "name": "Unbekannt", "status": "abgemeldet" },
            { "id": "t4", "name": "FF Muster Trupp 4", "status": "zurueck" }
          ]
        }
    """.trimIndent()

    private fun trupp(
        status: TruppStatus = TruppStatus.IM_EINSATZ,
        rueckzugAt: Long? = now + 14 * min,
        achtungAt: Long? = now + 6 * min,
        kritischAt: Long? = now + 11 * min,
        rueckzugSeit: Long? = null,
        dringlichkeit: WidgetColor? = WidgetColor.OK,
    ) = AtemschutzWidgetTrupp(
        id = "t",
        name = "FF Muster Trupp 1",
        status = status,
        rueckzugAt = rueckzugAt,
        achtungAt = achtungAt,
        kritischAt = kritischAt,
        rueckzugSeit = rueckzugSeit,
        dringlichkeit = dringlichkeit,
    )

    private fun state(vararg trupps: AtemschutzWidgetTrupp, generatedAt: Long = now, firecallId: String = "call1") =
        AtemschutzWidgetState(
            firecallId = firecallId,
            firecallName = "Brand",
            generatedAt = generatedAt,
            canWrite = true,
            more = 0,
            trupps = trupps.toList(),
        )

    @Test
    fun parsesAllFields() {
        val state = AtemschutzWidgetModel.parse(fullJson)
        assertNotNull(state)
        state!!
        assertEquals("call1", state.firecallId)
        assertEquals("Brand Musterstraße", state.firecallName)
        assertEquals(now, state.generatedAt)
        assertTrue(state.canWrite)
        assertEquals(2, state.more)
        val t1 = state.trupps[0]
        assertEquals("t1", t1.id)
        assertEquals("FF Muster Trupp 1", t1.name)
        assertEquals(TruppStatus.IM_EINSATZ, t1.status)
        assertEquals(now - 10 * min, t1.abmarschAt)
        assertEquals(now + 14 * min, t1.rueckzugAt)
        assertEquals(now + 6 * min, t1.achtungAt)
        assertEquals(now + 11 * min, t1.kritischAt)
        assertNull(t1.rueckzugSeit)
        assertEquals(WidgetColor.OK, t1.dringlichkeit)
        assertEquals(280, t1.druck)
        assertEquals(now - 2 * min, t1.druckAt)
        assertEquals(7.5, t1.barProMin!!, 0.0)
        assertEquals(265, t1.vermutet)
        assertEquals("OG 2", t1.ziel)
        assertEquals(35, t1.fortschritt)
    }

    @Test
    fun missingOptionalFieldsAreNull() {
        val t2 = AtemschutzWidgetModel.parse(fullJson)!!.trupps[1]
        assertEquals(TruppStatus.BEREIT, t2.status)
        assertEquals(300, t2.druck)
        assertNull(t2.druckAt)
        assertNull(t2.barProMin)
        assertNull(t2.rueckzugAt)
        assertNull(t2.achtungAt)
        assertNull(t2.kritischAt)
        assertNull(t2.dringlichkeit)
        assertNull(t2.ziel)
        assertNull(t2.fortschritt)
    }

    @Test
    fun zeroStaysDistinctFromMissing() {
        val state = AtemschutzWidgetModel.parse(
            """{"firecallId":"c","generatedAt":1,"canWrite":false,"more":0,
               "trupps":[{"id":"a","name":"A","status":"zurueck","druck":0,"fortschritt":0}]}""",
        )!!
        assertEquals(0, state.trupps[0].druck)
        assertEquals(0, state.trupps[0].fortschritt)
        assertNull(state.trupps[0].druckAt)
    }

    @Test
    fun dropsRowsWithUnknownStatus() {
        val state = AtemschutzWidgetModel.parse(fullJson)!!
        assertEquals(listOf("t1", "t2", "t4"), state.trupps.map { it.id })
    }

    @Test
    fun brokenJsonIsNull() {
        assertNull(AtemschutzWidgetModel.parse("{not json"))
        assertNull(AtemschutzWidgetModel.parse(""))
        assertNull(AtemschutzWidgetModel.parse(null))
        assertNull(AtemschutzWidgetModel.parse("""{"trupps":[]}""")) // ohne Einsatz
    }

    @Test
    fun colorFollowsTheThresholds() {
        val t = trupp()
        assertEquals(WidgetColor.OK, AtemschutzWidgetModel.colorAt(t, now))
        assertEquals(WidgetColor.ACHTUNG, AtemschutzWidgetModel.colorAt(t, now + 6 * min))
        assertEquals(WidgetColor.ACHTUNG, AtemschutzWidgetModel.colorAt(t, now + 10 * min))
        assertEquals(WidgetColor.KRITISCH, AtemschutzWidgetModel.colorAt(t, now + 11 * min))
        assertEquals(WidgetColor.UEBERSCHRITTEN, AtemschutzWidgetModel.colorAt(t, now + 14 * min))
        assertEquals(WidgetColor.UEBERSCHRITTEN, AtemschutzWidgetModel.colorAt(t, now + 30 * min))
    }

    @Test
    fun colorAfterRetreatIsTheDeliveredUrgency() {
        val t = trupp(rueckzugSeit = now - min, achtungAt = null, kritischAt = null, dringlichkeit = WidgetColor.KRITISCH)
        assertEquals(WidgetColor.KRITISCH, AtemschutzWidgetModel.colorAt(t, now))
        assertEquals(WidgetColor.KRITISCH, AtemschutzWidgetModel.colorAt(t, now + 60 * min))
    }

    @Test
    fun colorIsNeutralWhenNotDeployed() {
        TruppStatus.entries.filter { it != TruppStatus.IM_EINSATZ }.forEach { status ->
            assertEquals(WidgetColor.NEUTRAL, AtemschutzWidgetModel.colorAt(trupp(status = status), now))
        }
    }

    @Test
    fun nextColorChangeIsTheSmallestFutureThreshold() {
        val a = trupp(achtungAt = now + 6 * min, kritischAt = now + 11 * min, rueckzugAt = now + 14 * min)
        val b = trupp(achtungAt = now - min, kritischAt = now + 4 * min, rueckzugAt = now + 7 * min)
        val retreating = trupp(rueckzugSeit = now - min, achtungAt = null, kritischAt = null, rueckzugAt = now + min)
        val ready = trupp(status = TruppStatus.BEREIT, achtungAt = now + min)
        assertEquals(now + 4 * min, AtemschutzWidgetModel.nextColorChange(state(a, b, retreating, ready), now))
        assertEquals(now + 6 * min, AtemschutzWidgetModel.nextColorChange(state(a, b), now + 4 * min))
    }

    @Test
    fun nextColorChangeWithoutFutureValueIsNull() {
        val past = trupp(achtungAt = now - 3 * min, kritischAt = now - 2 * min, rueckzugAt = now - min)
        assertNull(AtemschutzWidgetModel.nextColorChange(state(past), now))
        assertNull(AtemschutzWidgetModel.nextColorChange(state(), now))
    }

    @Test
    fun nextRenderIncludesTheMomentTheStandTurnsStale() {
        val past = trupp(achtungAt = now - 3 * min, kritischAt = now - 2 * min, rueckzugAt = now - min)
        assertEquals(now + 15 * min, AtemschutzWidgetModel.nextRender(state(past), now))
        assertEquals(now + 6 * min, AtemschutzWidgetModel.nextRender(state(trupp()), now))
        assertNull(AtemschutzWidgetModel.nextRender(state(past), now + 15 * min))
    }

    private fun estimating(
        vermutet: Int? = 265,
        barProMin: Double? = 7.5,
        status: TruppStatus = TruppStatus.IM_EINSATZ,
    ) = trupp(status = status).copy(druck = 280, druckAt = now - 2 * min, vermutet = vermutet, barProMin = barProMin)

    @Test
    fun estimatedPressureContinuesFromTheEstimateAtGeneratedAt() {
        // 265 bar zu `generatedAt`, 7,5 bar/min → nach 2 min 250 bar.
        assertEquals(265, AtemschutzWidgetModel.estimatedDruck(estimating(), now, now))
        assertEquals(250, AtemschutzWidgetModel.estimatedDruck(estimating(), now, now + 2 * min))
        // Nie unter 0, und vor `generatedAt` (Uhr des Geräts) zieht nichts ab.
        assertEquals(0, AtemschutzWidgetModel.estimatedDruck(estimating(), now, now + 60 * min))
        assertEquals(265, AtemschutzWidgetModel.estimatedDruck(estimating(), now, now - min))
    }

    @Test
    fun estimateStaysDuringAPause() {
        // Pause: kein Verbrauch mitgeliefert, der Wert bleibt stehen.
        assertEquals(265, AtemschutzWidgetModel.estimatedDruck(estimating(barProMin = null), now, now + 10 * min))
    }

    @Test
    fun noEstimateWithoutValueOrDeployment() {
        assertNull(AtemschutzWidgetModel.estimatedDruck(estimating(vermutet = null), now, now))
        assertEquals(260, AtemschutzWidgetModel.suggestedDruck(estimating(), now, now))
        assertNull(AtemschutzWidgetModel.suggestedDruck(estimating(vermutet = null), now, now))
        assertNull(AtemschutzWidgetModel.suggestedDruck(estimating(vermutet = 4), now, now))
        assertNull(AtemschutzWidgetModel.estimatedDruck(estimating(status = TruppStatus.ZURUECK), now, now))
    }

    @Test
    fun nextRenderEveryMinuteWhileAPressureIsEstimated() {
        val far = trupp(achtungAt = now + 30 * min, kritischAt = now + 40 * min, rueckzugAt = now + 50 * min)
            .copy(vermutet = 265, barProMin = 7.5)
        assertEquals(now + AtemschutzWidgetModel.ESTIMATE_REFRESH_MS, AtemschutzWidgetModel.nextRender(state(far), now))
        // Ohne Verbrauch (Pause) bleibt es beim alten Takt: hier „Stand" wird nach 15 min orange.
        assertEquals(now + 15 * min, AtemschutzWidgetModel.nextRender(state(far.copy(barProMin = null)), now))
    }

    @Test
    fun staleFifteenMinutesAfterGeneratedAt() {
        val s = state()
        assertFalse(AtemschutzWidgetModel.isStale(s, now + 15 * min - 1))
        assertTrue(AtemschutzWidgetModel.isStale(s, now + 15 * min))
    }

    @Test
    fun actionsPerStatus() {
        assertEquals(listOf(TruppAction.ABMARSCH), AtemschutzWidgetModel.actionsFor(trupp(TruppStatus.BEREIT), true))
        assertEquals(listOf(TruppAction.ABMARSCH), AtemschutzWidgetModel.actionsFor(trupp(TruppStatus.ZUGETEILT), true))
        assertEquals(
            listOf(TruppAction.DRUCKABFRAGE, TruppAction.RUECKKEHR),
            AtemschutzWidgetModel.actionsFor(trupp(TruppStatus.IM_EINSATZ), true),
        )
        assertEquals(listOf(TruppAction.BEREIT), AtemschutzWidgetModel.actionsFor(trupp(TruppStatus.ZURUECK), true))
        TruppStatus.entries.forEach {
            assertTrue(AtemschutzWidgetModel.actionsFor(trupp(it), false).isEmpty())
        }
    }

    @Test
    fun actionWireNamesMatchTheTsContract() {
        // src/common/widgetAction.ts, ATEMSCHUTZ_WIDGET_ACTIONS
        assertEquals(listOf("abmarsch", "druckabfrage", "rueckkehr", "bereit"), TruppAction.entries.map { it.wire })
        assertEquals(TruppAction.BEREIT, TruppAction.fromWire("bereit"))
        assertNull(TruppAction.fromWire("open"))
    }

    @Test
    fun pushOfAnotherFirecallIsDiscarded() {
        val incoming = state(firecallId = "other")
        assertFalse(AtemschutzWidgetModel.acceptsPush("call1", state(), incoming))
        assertFalse(AtemschutzWidgetModel.acceptsPush("call1", null, incoming))
        assertFalse(AtemschutzWidgetModel.acceptsPush(null, state(), incoming))
        assertTrue(AtemschutzWidgetModel.acceptsPush(null, null, incoming))
    }

    @Test
    fun olderPushOfTheSameFirecallIsDiscarded() {
        val current = state(generatedAt = now)
        assertFalse(AtemschutzWidgetModel.acceptsPush("call1", current, state(generatedAt = now - 1)))
        assertTrue(AtemschutzWidgetModel.acceptsPush("call1", current, state(generatedAt = now)))
        assertTrue(AtemschutzWidgetModel.acceptsPush("call1", current, state(generatedAt = now + 1)))
    }

    @Test
    fun revokeClearsOnlyTheAffectedFirecall() {
        assertTrue(AtemschutzWidgetModel.revokes("call1", state(), "call1"))
        assertTrue(AtemschutzWidgetModel.revokes(null, null, "call1"))
        assertFalse(AtemschutzWidgetModel.revokes("call2", state(firecallId = "call2"), "call1"))
        assertTrue(AtemschutzWidgetModel.revokes("call2", state(firecallId = "call2"), ""))
    }
}
