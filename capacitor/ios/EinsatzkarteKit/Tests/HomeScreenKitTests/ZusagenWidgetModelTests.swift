import XCTest
@testable import HomeScreenKit

/// Port of ZusagenWidgetModelTest.kt.
final class ZusagenWidgetModelTests: XCTestCase {
    private let now: Int64 = 1_800_000_000_000
    private let min: Int64 = 60_000

    /// State like `buildZusagenWidgetState` of the TypeScript side.
    private var fullJson: String {
        """
        {
          "firecallId": "call1",
          "firecallName": "Brand Musterstraße",
          "alarmAt": \(now - 5 * min),
          "generatedAt": \(now),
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
        """
    }

    private func parsed() throws -> ZusagenWidgetState { try XCTUnwrap(ZusagenWidgetModel.parse(fullJson)) }

    private func state(firecallId: String = "call1", alarmAt: Int64? = nil, generatedAt: Int64? = nil) -> ZusagenWidgetState {
        ZusagenWidgetState(
            firecallId: firecallId, firecallName: "Brand", alarmAt: alarmAt ?? now - 5 * min,
            generatedAt: generatedAt ?? now, canWrite: true, proposeLabel: .vorschlag, vehicles: [], persons: [],
            functions: [], more: 0
        )
    }

    func testParsesFullState() throws {
        let state = try parsed()
        XCTAssertEqual(state.firecallId, "call1")
        XCTAssertEqual(state.firecallName, "Brand Musterstraße")
        XCTAssertEqual(state.alarmAt, now - 5 * min)
        XCTAssertEqual(state.generatedAt, now)
        XCTAssertTrue(state.canWrite)
        XCTAssertEqual(state.proposeLabel, .auffuellen)
        XCTAssertEqual(state.vehicles.map(\.id), ["rlf", "klf"])
        XCTAssertEqual(state.vehicles[0].missing, "GK")
        XCTAssertNil(state.vehicles[1].missing)
        XCTAssertEqual(state.persons.map(\.id), ["p1", "p2", "p3", "p4"])
        XCTAssertEqual(state.persons[0].vehicle, 0)
        XCTAssertEqual(state.persons[0].function, "MA")
        XCTAssertNil(state.persons[2].vehicle)
        XCTAssertEqual(state.more, 3)
        XCTAssertEqual(state.functions.map(\.short), ["MA", "GK"])
    }

    func testVehicleIndexOutOfRangeCountsAsUnassigned() throws {
        XCTAssertNil(try XCTUnwrap(parsed().persons.first { $0.id == "p4" }).vehicle)
    }

    func testOptionalFieldsAbsent() throws {
        let state = try XCTUnwrap(ZusagenWidgetModel.parse(
            """
            {"firecallId":"c","firecallName":"X","alarmAt":1,"generatedAt":2,"canWrite":false,
             "vehicles":[],"persons":[{"id":"p","name":"N"}],"functions":[],"more":0}
            """
        ))
        XCTAssertNil(state.proposeLabel)
        XCTAssertFalse(state.canWrite)
        XCTAssertNil(state.persons[0].function)
        XCTAssertNil(state.persons[0].qualifications)
    }

    func testEmptyFirecallIdMeansNoAlarm() throws {
        let state = try XCTUnwrap(ZusagenWidgetModel.parse(
            """
            {"firecallId":"","firecallName":"","alarmAt":0,"generatedAt":\(now),"canWrite":false,
             "vehicles":[],"persons":[],"functions":[],"more":0}
            """
        ))
        XCTAssertFalse(state.hasAlarm)
        XCTAssertTrue(ZusagenWidgetModel.rows(state).isEmpty)
    }

    func testBrokenJsonOrMissingFirecallIsNil() {
        XCTAssertNil(ZusagenWidgetModel.parse("{nope"))
        XCTAssertNil(ZusagenWidgetModel.parse(""))
        XCTAssertNil(ZusagenWidgetModel.parse(nil))
        XCTAssertNil(ZusagenWidgetModel.parse(#"{"firecallName":"X"}"#))
    }

    func testCountsZusagenAtsAndAssigned() throws {
        // 4 persons + 3 omitted; ATS only as its own short name (not ATSL).
        XCTAssertEqual(try ZusagenWidgetModel.counts(parsed()), ZusagenCounts(zusagen: 7, ats: 2, assigned: 2))
    }

    func testRowsVehiclesFirstThenUnassigned() throws {
        let state = try parsed()
        XCTAssertEqual(ZusagenWidgetModel.rows(state), [
            .vehicle(index: 0, vehicle: state.vehicles[0], crew: [state.persons[0]]),
            .vehicle(index: 1, vehicle: state.vehicles[1], crew: [state.persons[1]]),
            .unassignedHeader(count: 5),
            .person(state.persons[2]),
            .person(state.persons[3]),
            .more(count: 3),
        ])
        XCTAssertEqual(state.vehicles[0].id, "rlf")
        XCTAssertEqual(state.persons[2].id, "p3")
        XCTAssertEqual(state.persons[3].id, "p4")
    }

    func testElapsedCountsOnlyWithinOneDay() {
        XCTAssertTrue(ZusagenWidgetModel.countsElapsed(state(alarmAt: now - 24 * 60 * min), nowMs: now))
        XCTAssertFalse(ZusagenWidgetModel.countsElapsed(state(alarmAt: now - 24 * 60 * min - 1), nowMs: now))
        XCTAssertFalse(ZusagenWidgetModel.countsElapsed(state(alarmAt: 0), nowMs: now))
    }

    func testStaleAfterTwoMinutesDuringChain() {
        let s = state(alarmAt: now - 5 * min, generatedAt: now)
        XCTAssertFalse(ZusagenWidgetModel.isStale(s, nowMs: now + 1 * min))
        XCTAssertTrue(ZusagenWidgetModel.isStale(s, nowMs: now + 2 * min))
    }

    func testStaleAfterFifteenMinutesAfterChain() {
        let s = state(alarmAt: now - 30 * min, generatedAt: now)
        XCTAssertFalse(ZusagenWidgetModel.isStale(s, nowMs: now + 10 * min))
        XCTAssertTrue(ZusagenWidgetModel.isStale(s, nowMs: now + 15 * min))
    }

    func testNextRenderAtTwoMinutesThenChainEndThenFifteen() {
        let s = state(alarmAt: now - 5 * min, generatedAt: now)
        XCTAssertEqual(ZusagenWidgetModel.nextRender(s, nowMs: now), now + 2 * min)
        XCTAssertEqual(ZusagenWidgetModel.nextRender(s, nowMs: now + 2 * min), now + 15 * min)
        // The end of the chain (alarmAt + 20 min = now + 15 min) coincides with the 15 min.
        XCTAssertNil(ZusagenWidgetModel.nextRender(s, nowMs: now + 15 * min))

        let late = state(alarmAt: now - 19 * min, generatedAt: now)
        // 2 min would be after the end of the chain: then the end counts.
        XCTAssertEqual(ZusagenWidgetModel.nextRender(late, nowMs: now), now + 1 * min)
    }

    func testPushOrderingSameFirecall() {
        let current = state(generatedAt: now)
        XCTAssertFalse(ZusagenWidgetModel.acceptsPush(current: current, incoming: state(generatedAt: now - 1)))
        XCTAssertTrue(ZusagenWidgetModel.acceptsPush(current: current, incoming: state(generatedAt: now + 1)))
        XCTAssertTrue(ZusagenWidgetModel.acceptsPush(current: nil, incoming: state()))
    }

    func testPushOfNewerAlarmReplacesOlderAlarm() {
        let current = state(firecallId: "old", alarmAt: now - 10 * min, generatedAt: now)
        XCTAssertTrue(ZusagenWidgetModel.acceptsPush(
            current: current, incoming: state(firecallId: "new", alarmAt: now - min, generatedAt: now - 1)
        ))
        // A chain still running for the older alarm does not displace the new one.
        let newer = state(firecallId: "new", alarmAt: now - min, generatedAt: now)
        XCTAssertFalse(ZusagenWidgetModel.acceptsPush(
            current: newer, incoming: state(firecallId: "old", alarmAt: now - 10 * min, generatedAt: now + 5)
        ))
    }

    func testPushOfNoAlarm() {
        let current = state(generatedAt: now)
        XCTAssertTrue(ZusagenWidgetModel.acceptsPush(
            current: current, incoming: state(firecallId: "", alarmAt: 0, generatedAt: now + 1)
        ))
        XCTAssertFalse(ZusagenWidgetModel.acceptsPush(
            current: current, incoming: state(firecallId: "", alarmAt: 0, generatedAt: now - 1)
        ))
        let empty = state(firecallId: "", alarmAt: 0, generatedAt: now)
        XCTAssertTrue(ZusagenWidgetModel.acceptsPush(current: empty, incoming: state(generatedAt: now - 10 * min)))
    }

    func testRevokedClearsMatchingFirecall() {
        let current = state(firecallId: "call1")
        XCTAssertTrue(ZusagenWidgetModel.revokes(current: current, firecallId: "call1"))
        XCTAssertTrue(ZusagenWidgetModel.revokes(current: current, firecallId: ""))
        XCTAssertFalse(ZusagenWidgetModel.revokes(current: current, firecallId: "other"))
        XCTAssertTrue(ZusagenWidgetModel.revokes(current: nil, firecallId: "other"))
        XCTAssertTrue(ZusagenWidgetModel.revokes(current: state(firecallId: ""), firecallId: "other"))
    }

    func testAtsMatchesWholeShortOnly() {
        func isAts(_ q: String?) -> Bool { ZusagenWidgetModel.isAts(ZusagenPerson(id: "p", name: "N", qualifications: q)) }
        XCTAssertTrue(isAts("ATS"))
        XCTAssertTrue(isAts("MA · ats"))
        XCTAssertFalse(isAts("ATSL"))
        XCTAssertFalse(isAts(nil))
    }

    // MARK: iOS only

    func testTimelineContainsTheStaleLimitsAndTheEndOfTheClock() {
        let s = state(alarmAt: now - 5 * min, generatedAt: now)
        let dates = ZusagenWidgetModel.timeline(s, nowMs: now)
        XCTAssertEqual(dates, [now, now + 2 * min, now + 15 * min, now - 5 * min + 24 * 60 * min + 1])
        XCTAssertFalse(ZusagenWidgetModel.countsElapsed(s, nowMs: dates.last!))
    }

    private let heights = ZusagenLayout.Heights(person: 50, label: 10) { _ in 40 }

    private func crowded(vehicles: Int, persons: Int, more: Int = 0) -> ZusagenWidgetState {
        var s = state()
        s.vehicles = (0..<vehicles).map {
            ZusagenVehicle(id: "v\($0)", name: "", summary: "", missing: $0 == vehicles - 1 ? "GK" : nil)
        }
        s.persons = (0..<persons).map { ZusagenPerson(id: "p\($0)", name: "") }
        s.more = more
        return s
    }

    func testLayoutShowsEverythingThatFits() {
        let (vehicles, persons) = ZusagenLayout.column(crowded(vehicles: 2, persons: 1), height: 150, heights: heights)
        XCTAssertEqual(vehicles, .init(shown: [0, 1], hidden: 0))
        XCTAssertEqual(persons.shown.map(\.id), ["p0"])
        XCTAssertEqual(persons.hidden, 0)
    }

    func testLayoutPrefersIncompleteVehiclesAndKeepsRoomForPersons() {
        let (vehicles, persons) = ZusagenLayout.column(crowded(vehicles: 6, persons: 5, more: 2), height: 250, heights: heights)
        // The last vehicle misses a position, so it stays; the order remains.
        XCTAssertEqual(vehicles, .init(shown: [0, 1, 5], hidden: 3))
        XCTAssertEqual(persons.shown.map(\.id), ["p0", "p1"])
        XCTAssertEqual(persons.hidden, 5)
    }

    func testLayoutNeverExceedsTheHeight() {
        for height in stride(from: 0.0, through: 500, by: 7) {
            for vehicleCount in 0...7 {
                for personCount in 0...7 {
                    let s = crowded(vehicles: vehicleCount, persons: personCount, more: personCount % 2)
                    let (vehicles, persons) = ZusagenLayout.column(s, height: height, heights: heights)
                    XCTAssertEqual(vehicles.shown.count + vehicles.hidden, vehicleCount)
                    XCTAssertEqual(persons.shown.count + persons.hidden, personCount + s.more)
                    guard !vehicles.shown.isEmpty || !persons.shown.isEmpty else { continue }
                    let hasPersons = personCount + s.more > 0
                    let used = Double(vehicles.shown.count) * 40 + (vehicles.hidden > 0 ? 10 : 0)
                        + (hasPersons ? 10 : 0) + Double(persons.shown.count) * 50
                        + (persons.hidden > 0 && !persons.shown.isEmpty ? 10 : 0)
                    XCTAssertLessThanOrEqual(used, height)
                }
            }
        }
    }
}
