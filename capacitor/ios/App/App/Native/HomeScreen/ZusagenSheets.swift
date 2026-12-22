import HomeScreenKit
import SwiftUI

/// Person → vehicle (or "nicht eingeteilt") → function.
struct AssignPersonSheet: View {
    @ObservedObject var model: WidgetRequestModel
    let state: ZusagenWidgetState
    let person: ZusagenPerson
    /// Vehicle chosen in the first step.
    @State private var vehicle: ZusagenVehicle?

    var body: some View {
        if let vehicle { functions(vehicle) } else { vehicles }
    }

    private var vehicles: some View {
        WidgetRequestSheet(model: model, title: WidgetText.personTitle(person.name), hint: person.qualifications) {
            Section {
                ForEach(ZusagenActionInput.vehicleChoices(state, person), id: \.vehicleId) { choice in
                    let name = choice.name ?? WidgetText.unassigned
                    ChoiceRow(title: choice.current ? WidgetText.current(name) : name, checked: choice.current) {
                        if choice.vehicleId == ZusagenActionInput.unassigned || state.functions.isEmpty {
                            submit(choice.vehicleId, nil)
                        } else {
                            vehicle = state.vehicles.first { $0.id == choice.vehicleId }
                        }
                    }
                }
            }
        }
    }

    /// A tap assigns right away; "Einteilen" takes the preselection.
    private func functions(_ vehicle: ZusagenVehicle) -> some View {
        let preselected = ZusagenActionInput.preselectedFunction(state, person)
        return WidgetRequestSheet(
            model: model,
            title: WidgetText.functionTitle(person.name, vehicle.name),
            hint: person.qualifications,
            back: .init(title: WidgetText.back) { self.vehicle = nil },
            save: .init(title: WidgetText.assign) { submit(vehicle.id, state.functions[preselected].id) }
        ) {
            Section {
                ForEach(Array(state.functions.enumerated()), id: \.element.id) { index, function in
                    ChoiceRow(title: function.short, checked: index == preselected) { submit(vehicle.id, function.id) }
                }
            }
        }
    }

    private func submit(_ vehicleId: String, _ functionId: String?) {
        guard !ZusagenActionInput.isUnchanged(state, person, vehicleId: vehicleId, functionId: functionId) else {
            return model.close()
        }
        model.send(ZusagenActionInput.request(
            state, ZusagenActionInput.actionAssign, targetId: person.id,
            values: ZusagenActionInput.assignValues(vehicleId: vehicleId, functionId: functionId)
        ))
    }
}

/// Check list of all commitments for one vehicle.
struct VehicleCrewSheet: View {
    @ObservedObject var model: WidgetRequestModel
    let state: ZusagenWidgetState
    let vehicle: ZusagenVehicle
    let entries: [ZusagenActionInput.ChecklistEntry]
    @State private var checked: Set<String>

    init(model: WidgetRequestModel, state: ZusagenWidgetState, vehicleIndex: Int) {
        self.model = model
        self.state = state
        vehicle = state.vehicles[vehicleIndex]
        entries = ZusagenActionInput.checklist(state, vehicleIndex: vehicleIndex)
        _checked = State(initialValue: Set(entries.filter(\.checked).map(\.person.id)))
    }

    var body: some View {
        WidgetRequestSheet(
            model: model,
            title: WidgetText.vehicleTitle(vehicle.name),
            hint: [vehicle.summary, vehicle.missing.map(WidgetText.missing) ?? ""]
                .filter { !$0.isEmpty }.joined(separator: WidgetText.separator),
            save: .init(title: WidgetText.save, perform: submit)
        ) {
            Section {
                if entries.isEmpty { Text(WidgetText.noPersons).foregroundStyle(.secondary) }
                ForEach(entries, id: \.person.id) { entry in
                    let id = entry.person.id
                    ChoiceRow(
                        title: entry.otherVehicle.map { WidgetText.onVehicle(entry.person.name, $0) } ?? entry.person.name,
                        checked: checked.contains(id),
                        dimmed: entry.otherVehicle != nil
                    ) {
                        if checked.remove(id) == nil { checked.insert(id) }
                    }
                }
            }
        }
    }

    private func submit() {
        guard ZusagenActionInput.checklistChanged(entries, checked: checked) else { return model.close() }
        model.send(ZusagenActionInput.request(
            state, ZusagenActionInput.actionSetVehicle, targetId: vehicle.id,
            values: ZusagenActionInput.setVehicleValues(entries, checked: checked)
        ))
    }
}

private struct ChoiceRow: View {
    let title: String
    let checked: Bool
    var dimmed = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Text(title)
                Spacer()
                if checked { Image(systemName: "checkmark").foregroundStyle(.tint) }
            }
            .contentShape(Rectangle())
        }
        .foregroundStyle(.primary)
        .opacity(dimmed ? 0.55 : 1)
        .accessibilityAddTraits(checked ? .isSelected : [])
    }
}
