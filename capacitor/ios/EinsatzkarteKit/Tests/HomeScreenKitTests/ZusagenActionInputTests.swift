import XCTest
@testable import HomeScreenKit

/// Port of ZusagenActionInputTest.kt.
final class ZusagenActionInputTests: XCTestCase {
    private let max = ZusagenPerson(id: "p1", name: "Muster Max", vehicle: 0, function: "MA")
    private let eva = ZusagenPerson(id: "p2", name: "Beispiel Eva", vehicle: 1)
    private let tom = ZusagenPerson(id: "p3", name: "Test Tom")

    private lazy var state = ZusagenWidgetState(
        firecallId: "call1",
        firecallName: "Brand",
        alarmAt: 1,
        generatedAt: 2,
        canWrite: true,
        proposeLabel: .vorschlag,
        vehicles: [
            ZusagenVehicle(id: "rlf", name: "RLF", summary: "1:6"),
            ZusagenVehicle(id: "klf", name: "KLF", summary: "1:2"),
        ],
        persons: [max, eva, tom],
        functions: [
            ZusagenFunction(id: "Maschinist", short: "MA"),
            ZusagenFunction(id: "Gruppenkommandant", short: "GK"),
            ZusagenFunction(id: "Feuerwehrmann", short: "FM"),
        ],
        more: 0
    )

    private var withoutFm: ZusagenWidgetState {
        var copy = state
        copy.functions = Array(state.functions.prefix(2))
        return copy
    }

    func testVehicleChoicesUnassignedFirstAndCurrentMarked() {
        let choices = ZusagenActionInput.vehicleChoices(state, max)
        XCTAssertEqual(choices.map(\.vehicleId), ["", "rlf", "klf"])
        XCTAssertEqual(choices.map(\.current), [false, true, false])
        XCTAssertTrue(ZusagenActionInput.vehicleChoices(state, tom)[0].current)
    }

    func testFunctionChoicesPreselectCurrentElseFm() {
        XCTAssertEqual(state.functions.map(\.id), ["Maschinist", "Gruppenkommandant", "Feuerwehrmann"])
        XCTAssertEqual(ZusagenActionInput.preselectedFunction(state, max), 0)
        // Without a function is FM, as in the assignment of the web app.
        XCTAssertEqual(ZusagenActionInput.preselectedFunction(state, eva), 2)
        XCTAssertEqual(ZusagenActionInput.preselectedFunction(withoutFm, eva), 0)
    }

    func testQuickVehiclesAreTheFirstFour() {
        var many = state
        many.vehicles = (1...6).map { ZusagenVehicle(id: "v\($0)", name: "F\($0)", summary: "") }
        XCTAssertEqual(ZusagenActionInput.quickVehicles(many).map(\.id), ["v1", "v2", "v3", "v4"])
        XCTAssertEqual(ZusagenActionInput.quickVehicles(state).map(\.id), ["rlf", "klf"])
    }

    func testQuickAssignAsFmOrWithoutFunction() {
        XCTAssertEqual(
            ZusagenActionInput.quickAssignValues(state, vehicleId: "rlf"),
            ["vehicleId": "rlf", "funktion": "Feuerwehrmann"]
        )
        XCTAssertEqual(ZusagenActionInput.quickAssignValues(withoutFm, vehicleId: "rlf"), ["vehicleId": "rlf"])
    }

    func testAssignValuesSendFunctionIdOnlyWithVehicle() {
        XCTAssertEqual(
            ZusagenActionInput.assignValues(vehicleId: "rlf", functionId: "Gruppenkommandant"),
            ["vehicleId": "rlf", "funktion": "Gruppenkommandant"]
        )
        XCTAssertEqual(ZusagenActionInput.assignValues(vehicleId: "", functionId: "Maschinist"), ["vehicleId": ""])
    }

    func testUnchangedSelectionSendsNothing() {
        XCTAssertTrue(ZusagenActionInput.isUnchanged(state, max, vehicleId: "rlf", functionId: "Maschinist"))
        XCTAssertFalse(ZusagenActionInput.isUnchanged(state, max, vehicleId: "rlf", functionId: nil))
        XCTAssertFalse(ZusagenActionInput.isUnchanged(state, max, vehicleId: "klf", functionId: "Maschinist"))
        XCTAssertTrue(ZusagenActionInput.isUnchanged(state, tom, vehicleId: "", functionId: nil))
        XCTAssertFalse(ZusagenActionInput.isUnchanged(state, tom, vehicleId: "rlf", functionId: nil))
    }

    func testChecklistMarksCrewAndOtherVehicle() {
        XCTAssertEqual(ZusagenActionInput.checklist(state, vehicleIndex: 0), [
            .init(person: max, checked: true, otherVehicle: nil),
            .init(person: eva, checked: false, otherVehicle: "KLF"),
            .init(person: tom, checked: false, otherVehicle: nil),
        ])
    }

    func testChecklistToPersonIdsInListOrder() {
        let entries = ZusagenActionInput.checklist(state, vehicleIndex: 0)
        let checked: Set = ["p3", "p2", "p1"]
        XCTAssertEqual(ZusagenActionInput.personIdsForVehicle(entries, checked: checked), ["p1", "p2", "p3"])
        XCTAssertEqual(ZusagenActionInput.personIdsForVehicle(entries, checked: []), [])
        XCTAssertTrue(ZusagenActionInput.checklistChanged(entries, checked: checked))
        XCTAssertFalse(ZusagenActionInput.checklistChanged(entries, checked: ["p1"]))
    }

    func testSetVehicleValuesSendCheckedAndShownPersons() {
        let entries = ZusagenActionInput.checklist(state, vehicleIndex: 0)
        XCTAssertEqual(
            ZusagenActionInput.setVehicleValues(entries, checked: ["p3", "p1"]),
            ["personIds": ["p1", "p3"], "shownIds": ["p1", "p2", "p3"]]
        )
        // Even with nobody checked the request names everybody who was shown.
        XCTAssertEqual(
            ZusagenActionInput.setVehicleValues(entries, checked: []),
            ["personIds": [], "shownIds": ["p1", "p2", "p3"]]
        )
    }

    func testVehicleIndexById() {
        XCTAssertEqual(ZusagenActionInput.vehicleIndex(state, vehicleId: "klf"), 1)
        XCTAssertNil(ZusagenActionInput.vehicleIndex(state, vehicleId: "x"))
    }

    // MARK: iOS only (on Android this logic sits in the activities)

    func testQuickAssignChecksTheStoredState() {
        func command(_ state: ZusagenWidgetState?, _ firecall: String, _ person: String, _ vehicle: String) -> WidgetCommand {
            ZusagenActionInput.quickAssignCommand(state: state, firecallId: firecall, personId: person, vehicleId: vehicle)
        }
        guard case let .dispatch(request) = command(state, "call1", "p3", "rlf") else {
            return XCTFail("expected a request")
        }
        XCTAssertEqual(request.action, "assign")
        XCTAssertEqual(request.targetId, "p3")
        XCTAssertEqual(request.values, ["vehicleId": "rlf", "funktion": "Feuerwehrmann"])
        XCTAssertEqual(command(state, "other", "p3", "rlf"), .targetGone)
        XCTAssertEqual(command(state, "call1", "px", "rlf"), .targetGone)
        XCTAssertEqual(command(state, "call1", "p3", "x"), .targetGone)
        XCTAssertEqual(command(nil, "call1", "p3", "rlf"), .openPath("/einteilung"))
    }

    func testProposeNeedsRulesAndWriteAccess() {
        guard case let .dispatch(request) = ZusagenActionInput.proposeCommand(state: state) else {
            return XCTFail("expected a request")
        }
        XCTAssertEqual(request.action, "propose")
        XCTAssertEqual(request.targetId, "")
        var other = state
        other.proposeLabel = nil
        XCTAssertEqual(ZusagenActionInput.proposeCommand(state: other), .ignored)
        other = state
        other.canWrite = false
        XCTAssertEqual(ZusagenActionInput.proposeCommand(state: other), .ignored)
        XCTAssertEqual(ZusagenActionInput.proposeCommand(state: nil), .ignored)
    }

    func testRefreshWithoutAnAlarmOpensTheAssignment() {
        var none = state
        none.firecallId = ""
        XCTAssertEqual(ZusagenActionInput.refreshCommand(state: none), .openPath("/einteilung"))
        XCTAssertEqual(ZusagenActionInput.refreshCommand(state: nil), .openPath("/einteilung"))
        guard case let .dispatch(request) = ZusagenActionInput.refreshCommand(state: state) else {
            return XCTFail("expected a request")
        }
        XCTAssertEqual(request.action, "refresh")
    }
}
