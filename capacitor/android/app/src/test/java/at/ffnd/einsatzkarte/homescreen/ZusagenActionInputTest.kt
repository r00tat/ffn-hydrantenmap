package at.ffnd.einsatzkarte.homescreen

import at.ffnd.einsatzkarte.homescreen.ZusagenActionInput.ChecklistEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ZusagenActionInputTest {

    private val rlf = ZusagenVehicle("rlf", "RLF", "1:6")
    private val klf = ZusagenVehicle("klf", "KLF", "1:2")
    private val max = ZusagenPerson("p1", "Muster Max", vehicle = 0, function = "MA")
    private val eva = ZusagenPerson("p2", "Beispiel Eva", vehicle = 1)
    private val tom = ZusagenPerson("p3", "Test Tom")

    private val state = ZusagenWidgetState(
        firecallId = "call1",
        firecallName = "Brand",
        alarmAt = 1L,
        generatedAt = 2L,
        canWrite = true,
        proposeLabel = ProposeLabel.VORSCHLAG,
        vehicles = listOf(rlf, klf),
        persons = listOf(max, eva, tom),
        functions = listOf(
            ZusagenFunction("Maschinist", "MA"),
            ZusagenFunction("Gruppenkommandant", "GK"),
            ZusagenFunction("Feuerwehrmann", "FM"),
        ),
        more = 0,
    )

    @Test
    fun vehicleChoicesUnassignedFirstAndCurrentMarked() {
        val choices = ZusagenActionInput.vehicleChoices(state, max)
        assertEquals(listOf("", "rlf", "klf"), choices.map { it.vehicleId })
        assertEquals(listOf(false, true, false), choices.map { it.current })
        assertTrue(ZusagenActionInput.vehicleChoices(state, tom)[0].current)
    }

    @Test
    fun functionChoicesPreselectCurrentElseFm() {
        val choices = ZusagenActionInput.functionChoices(state)
        assertEquals(listOf("Maschinist", "Gruppenkommandant", "Feuerwehrmann"), choices.map { it.functionId })
        assertEquals(0, ZusagenActionInput.preselectedFunction(state, max))
        // Ohne Funktion ist FM — wie in der Fahrzeugeinteilung der Web-App.
        assertEquals(2, ZusagenActionInput.preselectedFunction(state, eva))
        val withoutFm = state.copy(functions = state.functions.take(2))
        assertEquals(0, ZusagenActionInput.preselectedFunction(withoutFm, eva))
    }

    @Test
    fun quickVehiclesAreTheFirstFour() {
        val many = state.copy(vehicles = (1..6).map { ZusagenVehicle("v$it", "F$it", "") })
        assertEquals(listOf("v1", "v2", "v3", "v4"), ZusagenActionInput.quickVehicles(many).map { it.id })
        assertEquals(listOf("rlf", "klf"), ZusagenActionInput.quickVehicles(state).map { it.id })
    }

    @Test
    fun quickAssignAsFmOrWithoutFunction() {
        assertEquals(
            mapOf("vehicleId" to "rlf", "funktion" to "Feuerwehrmann"),
            ZusagenActionInput.quickAssignValues(state, "rlf"),
        )
        val withoutFm = state.copy(functions = state.functions.take(2))
        assertEquals(mapOf("vehicleId" to "rlf"), ZusagenActionInput.quickAssignValues(withoutFm, "rlf"))
    }

    @Test
    fun assignValuesSendFunctionIdOnlyWithVehicle() {
        assertEquals(
            mapOf("vehicleId" to "rlf", "funktion" to "Gruppenkommandant"),
            ZusagenActionInput.assignValues("rlf", "Gruppenkommandant"),
        )
        assertEquals(mapOf("vehicleId" to ""), ZusagenActionInput.assignValues("", "Maschinist"))
    }

    @Test
    fun unchangedSelectionSendsNothing() {
        assertTrue(ZusagenActionInput.isUnchanged(state, max, "rlf", "Maschinist"))
        assertFalse(ZusagenActionInput.isUnchanged(state, max, "rlf", null))
        assertFalse(ZusagenActionInput.isUnchanged(state, max, "klf", "Maschinist"))
        assertTrue(ZusagenActionInput.isUnchanged(state, tom, "", null))
        assertFalse(ZusagenActionInput.isUnchanged(state, tom, "rlf", null))
    }

    @Test
    fun checklistMarksCrewAndOtherVehicle() {
        val entries = ZusagenActionInput.checklist(state, 0)
        assertEquals(
            listOf(
                ChecklistEntry(max, checked = true, otherVehicle = null),
                ChecklistEntry(eva, checked = false, otherVehicle = "KLF"),
                ChecklistEntry(tom, checked = false, otherVehicle = null),
            ),
            entries,
        )
    }

    @Test
    fun checklistToPersonIdsInListOrder() {
        val entries = ZusagenActionInput.checklist(state, 0)
        val checked = setOf("p3", "p2", "p1")
        assertEquals(listOf("p1", "p2", "p3"), ZusagenActionInput.personIdsForVehicle(entries, checked))
        assertEquals(emptyList<String>(), ZusagenActionInput.personIdsForVehicle(entries, emptySet()))
        assertTrue(ZusagenActionInput.checklistChanged(entries, checked))
        assertFalse(ZusagenActionInput.checklistChanged(entries, setOf("p1")))
    }

    @Test
    fun setVehicleValuesSendCheckedAndShownPersons() {
        val entries = ZusagenActionInput.checklist(state, 0)
        assertEquals(
            mapOf("personIds" to listOf("p1", "p3"), "shownIds" to listOf("p1", "p2", "p3")),
            ZusagenActionInput.setVehicleValues(entries, setOf("p3", "p1")),
        )
        // Auch ohne Abgehakte nennt der Auftrag alle Gezeigten.
        assertEquals(
            mapOf("personIds" to emptyList<String>(), "shownIds" to listOf("p1", "p2", "p3")),
            ZusagenActionInput.setVehicleValues(entries, emptySet()),
        )
    }

    @Test
    fun vehicleIndexById() {
        assertEquals(1, ZusagenActionInput.vehicleIndex(state, "klf"))
        assertNull(ZusagenActionInput.vehicleIndex(state, "x"))
    }
}
