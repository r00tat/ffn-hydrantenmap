package at.ffnd.einsatzkarte.homescreen

/**
 * Eingaben der Popups am Zusagen-Widget (ZusagenActionActivity): Auswahl
 * der Fahrzeuge und Funktionen, Liste zum Abhaken und die `values` der
 * Aufträge. Fachlich prüft die Web-App (`useZusagenWidgetAction`). Ohne
 * Android-Abhängigkeiten, damit es als JVM-Test läuft.
 */
object ZusagenActionInput {

    /** `type` des Auftrags (`WidgetType` in src/common/widgetPush.ts). */
    const val WIDGET_TYPE = "zusagen"

    /** `action` der Aufträge (Vertrag mit `useZusagenWidgetAction`). */
    const val ACTION_ASSIGN = "assign"
    const val ACTION_SET_VEHICLE = "setVehicle"
    const val ACTION_PROPOSE = "propose"
    const val ACTION_REFRESH = "refresh"

    /** `vehicleId` für „nicht eingeteilt". */
    const val UNASSIGNED = ""

    /** Eine Zeile der Fahrzeugwahl; [vehicleId] leer = „nicht eingeteilt". */
    data class VehicleChoice(val vehicleId: String, val name: String?, val current: Boolean)

    /** „nicht eingeteilt" zuerst, dann die Fahrzeuge; das aktuelle ist markiert. */
    fun vehicleChoices(state: ZusagenWidgetState, person: ZusagenPerson): List<VehicleChoice> =
        listOf(VehicleChoice(UNASSIGNED, null, person.vehicle == null)) +
            state.vehicles.mapIndexed { index, vehicle ->
                VehicleChoice(vehicle.id, vehicle.name, person.vehicle == index)
            }

    /**
     * Funktion der Vorgabe (`DEFAULT_CREW_FUNKTION` in src/common/crewFunktionen.ts):
     * „ohne Funktion" gibt es nicht, wer nichts Besonderes macht, ist FM.
     */
    const val DEFAULT_FUNCTION_ID = "Feuerwehrmann"

    /** Eine Zeile der Funktionswahl. */
    data class FunctionChoice(val functionId: String, val short: String)

    fun functionChoices(state: ZusagenWidgetState): List<FunctionChoice> =
        state.functions.map { FunctionChoice(it.id, it.short) }

    /** Vorwahl der Funktion: die bisherige der Person, sonst FM, sonst die erste. */
    fun preselectedFunction(state: ZusagenWidgetState, person: ZusagenPerson): Int {
        ZusagenWidgetModel.currentFunction(state, person)
            ?.let { state.functions.indexOf(it) }
            ?.takeIf { it >= 0 }
            ?.let { return it }
        return state.functions.indexOfFirst { it.id == DEFAULT_FUNCTION_ID }.coerceAtLeast(0)
    }

    /** Ob die Auswahl nichts ändert — dann schickt das Popup keinen Auftrag. */
    fun isUnchanged(state: ZusagenWidgetState, person: ZusagenPerson, vehicleId: String, functionId: String?): Boolean {
        val currentVehicleId = person.vehicle?.let { state.vehicles.getOrNull(it)?.id } ?: UNASSIGNED
        if (currentVehicleId != vehicleId) return false
        if (vehicleId == UNASSIGNED) return true
        return ZusagenWidgetModel.currentFunction(state, person)?.id == functionId
    }

    /** So viele Fahrzeug-Chips trägt eine offene Zusage im Widget. */
    const val QUICK_VEHICLES = 4

    /** Fahrzeuge der Chips: die ersten in der Reihenfolge der Ausrückeordnung. */
    fun quickVehicles(state: ZusagenWidgetState): List<ZusagenVehicle> = state.vehicles.take(QUICK_VEHICLES)

    /** Ein Tipp auf einen Chip: als FM einteilen, ohne FM in der Auswahl ohne Funktion. */
    fun quickAssignValues(state: ZusagenWidgetState, vehicleId: String): Map<String, Any> =
        assignValues(vehicleId, DEFAULT_FUNCTION_ID.takeIf { id -> state.functions.any { it.id == id } })

    /** `values` von `assign`: ohne Fahrzeug keine Funktion. */
    fun assignValues(vehicleId: String, functionId: String?): Map<String, Any> {
        val values = linkedMapOf<String, Any>("vehicleId" to vehicleId)
        if (vehicleId != UNASSIGNED && !functionId.isNullOrBlank()) values["funktion"] = functionId
        return values
    }

    /**
     * Eine Zeile der Liste zum Abhaken. [otherVehicle] nennt das Fahrzeug,
     * auf dem die Person gerade sitzt, wenn es nicht dieses ist.
     */
    data class ChecklistEntry(val person: ZusagenPerson, val checked: Boolean, val otherVehicle: String?)

    /** Alle Zusagen; wer schon auf dem Fahrzeug ist, ist abgehakt. */
    fun checklist(state: ZusagenWidgetState, vehicleIndex: Int): List<ChecklistEntry> =
        state.persons.map { person ->
            val on = person.vehicle
            ChecklistEntry(
                person = person,
                checked = on == vehicleIndex,
                otherVehicle = if (on != null && on != vehicleIndex) state.vehicles.getOrNull(on)?.name else null,
            )
        }

    /** `personIds` von `setVehicle`: alle Abgehakten, in der Reihenfolge der Liste. */
    fun personIdsForVehicle(entries: List<ChecklistEntry>, checked: Set<String>): List<String> =
        entries.map { it.person.id }.filter { it in checked }

    /**
     * `shownIds` von `setVehicle`: alle, die in der Liste standen. Die Web-App
     * nimmt nur von ihnen ab, wer nicht mehr abgehakt ist — wer im Widget
     * fehlte (gekürzte Liste, älterer Stand), bleibt auf dem Fahrzeug.
     */
    fun shownIds(entries: List<ChecklistEntry>): List<String> = entries.map { it.person.id }

    /** `values` von `setVehicle`: `personIds` (abgehakt) und `shownIds` (gezeigt). */
    fun setVehicleValues(entries: List<ChecklistEntry>, checked: Set<String>): Map<String, List<String>> =
        linkedMapOf(
            "personIds" to personIdsForVehicle(entries, checked),
            "shownIds" to shownIds(entries),
        )

    /** Ob die Liste gegenüber dem Stand etwas ändert. */
    fun checklistChanged(entries: List<ChecklistEntry>, checked: Set<String>): Boolean =
        entries.any { it.checked != (it.person.id in checked) }

    /** Index eines Fahrzeugs nach seiner ID; unbekannt → `null`. */
    fun vehicleIndex(state: ZusagenWidgetState, vehicleId: String): Int? =
        state.vehicles.indexOfFirst { it.id == vehicleId }.takeIf { it >= 0 }
}
