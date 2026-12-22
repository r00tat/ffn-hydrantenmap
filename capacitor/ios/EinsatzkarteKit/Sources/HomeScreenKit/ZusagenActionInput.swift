import Foundation

/// Input of the Zusagen sheets and buttons: choices of vehicles and functions,
/// check list and the `values` of the requests. The web app checks the domain
/// rules (`useZusagenWidgetAction`).
public enum ZusagenActionInput {
    public static let widgetType = WidgetKind.zusagen

    /// `action` of the requests (contract with `useZusagenWidgetAction`).
    public static let actionAssign = "assign"
    public static let actionSetVehicle = "setVehicle"
    public static let actionPropose = "propose"
    public static let actionRefresh = "refresh"

    /// `vehicleId` for "nicht eingeteilt".
    public static let unassigned = ""

    /// One row of the vehicle choice; `name` is `nil` for "nicht eingeteilt".
    public struct VehicleChoice: Equatable {
        public let vehicleId: String
        public let name: String?
        public let current: Bool
    }

    public static func vehicleChoices(_ state: ZusagenWidgetState, _ person: ZusagenPerson) -> [VehicleChoice] {
        [VehicleChoice(vehicleId: unassigned, name: nil, current: person.vehicle == nil)]
            + state.vehicles.enumerated().map { index, vehicle in
                VehicleChoice(vehicleId: vehicle.id, name: vehicle.name, current: person.vehicle == index)
            }
    }

    /// `DEFAULT_CREW_FUNKTION` in src/common/crewFunktionen.ts: there is no
    /// "without a function", whoever does nothing special is FM.
    public static let defaultFunctionId = "Feuerwehrmann"

    /// Preselection: the current function of the person, else FM, else the first.
    public static func preselectedFunction(_ state: ZusagenWidgetState, _ person: ZusagenPerson) -> Int {
        if let current = ZusagenWidgetModel.currentFunction(state, person),
           let index = state.functions.firstIndex(of: current) {
            return index
        }
        return state.functions.firstIndex { $0.id == defaultFunctionId } ?? 0
    }

    /// Whether the choice changes nothing — then no request is sent.
    public static func isUnchanged(
        _ state: ZusagenWidgetState, _ person: ZusagenPerson, vehicleId: String, functionId: String?
    ) -> Bool {
        let currentVehicleId = person.vehicle.flatMap { state.vehicles.indices.contains($0) ? state.vehicles[$0].id : nil }
        guard (currentVehicleId ?? unassigned) == vehicleId else { return false }
        return vehicleId == unassigned || ZusagenWidgetModel.currentFunction(state, person)?.id == functionId
    }

    /// More vehicle chips in one row are not readable.
    public static let quickVehicleLimit = 4

    /// The first vehicles in the dispatch order.
    public static func quickVehicles(_ state: ZusagenWidgetState) -> [ZusagenVehicle] {
        Array(state.vehicles.prefix(quickVehicleLimit))
    }

    /// One tap on a chip assigns as FM, without a function if FM is not available.
    public static func quickAssignValues(_ state: ZusagenWidgetState, vehicleId: String) -> [String: ActionValue] {
        let hasDefault = state.functions.contains { $0.id == defaultFunctionId }
        return assignValues(vehicleId: vehicleId, functionId: hasDefault ? defaultFunctionId : nil)
    }

    /// `values` of `assign`: no function without a vehicle.
    public static func assignValues(vehicleId: String, functionId: String?) -> [String: ActionValue] {
        var values: [String: ActionValue] = ["vehicleId": .string(vehicleId)]
        if vehicleId != unassigned, let functionId, !functionId.isBlank { values["funktion"] = .string(functionId) }
        return values
    }

    /// One row of the check list; `otherVehicle` names the vehicle the person
    /// sits on if it is not this one.
    public struct ChecklistEntry: Equatable {
        public let person: ZusagenPerson
        public let checked: Bool
        public let otherVehicle: String?
    }

    public static func checklist(_ state: ZusagenWidgetState, vehicleIndex: Int) -> [ChecklistEntry] {
        state.persons.map { person in
            let other = person.vehicle.flatMap { index in
                index != vehicleIndex && state.vehicles.indices.contains(index) ? state.vehicles[index].name : nil
            }
            return ChecklistEntry(person: person, checked: person.vehicle == vehicleIndex, otherVehicle: other)
        }
    }

    /// `personIds` of `setVehicle`: all checked ones in the order of the list.
    public static func personIdsForVehicle(_ entries: [ChecklistEntry], checked: Set<String>) -> [String] {
        entries.map(\.person.id).filter(checked.contains)
    }

    /// `shownIds` of `setVehicle`: everybody on the list. The web app only takes
    /// those off the vehicle who are listed here and not checked; whoever was
    /// missing in the widget stays.
    public static func shownIds(_ entries: [ChecklistEntry]) -> [String] {
        entries.map(\.person.id)
    }

    public static func setVehicleValues(_ entries: [ChecklistEntry], checked: Set<String>) -> [String: ActionValue] {
        [
            "personIds": .strings(personIdsForVehicle(entries, checked: checked)),
            "shownIds": .strings(shownIds(entries)),
        ]
    }

    public static func checklistChanged(_ entries: [ChecklistEntry], checked: Set<String>) -> Bool {
        entries.contains { $0.checked != checked.contains($0.person.id) }
    }

    public static func vehicleIndex(_ state: ZusagenWidgetState, vehicleId: String) -> Int? {
        state.vehicles.firstIndex { $0.id == vehicleId }
    }

    // MARK: Buttons without input

    public static func proposeCommand(state: ZusagenWidgetState?) -> WidgetCommand {
        guard let state, state.hasAlarm, state.canWrite, state.proposeLabel != nil else { return .ignored }
        return .dispatch(request(state, actionPropose))
    }

    /// Without an alarm there is no firecall for the request; the opened app
    /// writes the state itself (`ZusagenWidgetSync`).
    public static func refreshCommand(state: ZusagenWidgetState?) -> WidgetCommand {
        guard let state, state.hasAlarm else { return .openPath(WidgetPath.einteilung) }
        return .dispatch(request(state, actionRefresh))
    }

    /// The timeline may be older than the stored state, so person and vehicle are looked up again.
    public static func quickAssignCommand(
        state: ZusagenWidgetState?, firecallId: String, personId: String, vehicleId: String
    ) -> WidgetCommand {
        guard let state, state.canWrite else { return .openPath(WidgetPath.einteilung) }
        guard state.firecallId == firecallId, state.persons.contains(where: { $0.id == personId }),
              vehicleIndex(state, vehicleId: vehicleId) != nil
        else { return .targetGone }
        return .dispatch(request(state, actionAssign, targetId: personId, values: quickAssignValues(state, vehicleId: vehicleId)))
    }

    public static func request(
        _ state: ZusagenWidgetState, _ action: String, targetId: String = "", values: [String: ActionValue] = [:]
    ) -> WidgetActionRequest {
        WidgetActionRequest(
            type: widgetType, firecallId: state.firecallId, action: action, targetId: targetId, values: values
        )
    }
}
