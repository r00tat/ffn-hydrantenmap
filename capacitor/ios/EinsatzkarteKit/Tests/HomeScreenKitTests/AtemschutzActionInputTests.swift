import XCTest
@testable import HomeScreenKit

/// Port of AtemschutzActionInputTest.kt.
final class AtemschutzActionInputTests: XCTestCase {
    private let vienna = TimeZone(identifier: "Europe/Vienna")!

    private func at(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int, _ second: Int = 0) -> Int64 {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = vienna
        return calendar.date(from: DateComponents(
            year: year, month: month, day: day, hour: hour, minute: minute, second: second
        ))!.ms
    }

    private func resolve(_ text: String, prefill: String, now: Int64) -> Int64? {
        AtemschutzActionInput.resolveTime(text, prefill: prefill, openedAtMs: now, nowMs: now, zone: vienna)
    }

    func testDruckEmptyOrZeroToFourHundred() {
        XCTAssertEqual(AtemschutzActionInput.parseDruck(""), .empty)
        XCTAssertEqual(AtemschutzActionInput.parseDruck("  "), .empty)
        XCTAssertEqual(AtemschutzActionInput.parseDruck(nil), .empty)
        XCTAssertEqual(AtemschutzActionInput.parseDruck("0"), .value(0))
        XCTAssertEqual(AtemschutzActionInput.parseDruck(" 300 "), .value(300))
        XCTAssertEqual(AtemschutzActionInput.parseDruck("400"), .value(400))
        XCTAssertEqual(AtemschutzActionInput.parseDruck("401"), .invalid)
        XCTAssertEqual(AtemschutzActionInput.parseDruck("-1"), .invalid)
        XCTAssertEqual(AtemschutzActionInput.parseDruck("2x0"), .invalid)
    }

    func testUnchangedPrefillKeepsTheMomentThePopupOpened() {
        let opened = at(2026, 12, 18, 10, 38, 27)
        let prefill = AtemschutzActionInput.formatTime(opened, zone: vienna)
        XCTAssertEqual(prefill, "10:38")
        XCTAssertEqual(
            AtemschutzActionInput.resolveTime(
                "10:38", prefill: prefill, openedAtMs: opened, nowMs: opened + 30_000, zone: vienna
            ),
            opened
        )
    }

    func testEditedTimeCountsForToday() {
        let now = at(2026, 12, 18, 10, 38, 27)
        XCTAssertEqual(resolve("10:30", prefill: "10:38", now: now), at(2026, 12, 18, 10, 30))
        XCTAssertEqual(resolve("905", prefill: "10:38", now: now), at(2026, 12, 18, 9, 5))
        // Up to 5 min ahead it stays today.
        XCTAssertEqual(resolve("10.43", prefill: "10:38", now: now), at(2026, 12, 18, 10, 43))
    }

    func testTimeMoreThanFiveMinutesAheadIsYesterday() {
        let now = at(2026, 12, 18, 0, 10)
        XCTAssertEqual(resolve("23:55", prefill: "00:10", now: now), at(2026, 12, 17, 23, 55))
    }

    func testUnreadableTimeIsNil() {
        let now = at(2026, 12, 18, 10, 0)
        XCTAssertNil(resolve("25:00", prefill: "10:00", now: now))
        XCTAssertNil(resolve("10:61", prefill: "10:00", now: now))
        XCTAssertNil(resolve("abc", prefill: "10:00", now: now))
        XCTAssertNil(resolve("", prefill: "10:00", now: now))
    }

    func testIsoInUtc() {
        XCTAssertEqual(AtemschutzActionInput.toIsoUtc(at(2026, 12, 18, 10, 38, 27)), "2026-12-18T09:38:27.000Z")
    }

    func testFieldsPerAction() {
        let abmarsch = AtemschutzActionInput.fields(for: .abmarsch)
        XCTAssertTrue(abmarsch.zeit && abmarsch.druck && abmarsch.auftrag && abmarsch.einsatzziel)
        XCTAssertFalse(abmarsch.amZiel || abmarsch.rueckzug || abmarsch.bemerkung)

        let druck = AtemschutzActionInput.fields(for: .druckabfrage)
        XCTAssertTrue(druck.zeit && druck.druck && druck.amZiel && druck.rueckzug && druck.bemerkung)
        XCTAssertFalse(druck.auftrag || druck.einsatzziel)

        let rueckkehr = AtemschutzActionInput.fields(for: .rueckkehr)
        XCTAssertTrue(rueckkehr.zeit && rueckkehr.druck)
        XCTAssertFalse(rueckkehr.amZiel || rueckkehr.rueckzug || rueckkehr.bemerkung || rueckkehr.auftrag)

        XCTAssertEqual(
            AtemschutzActionInput.fields(for: .bereit),
            AtemschutzActionInput.Fields(
                zeit: false, druck: false, amZiel: false, rueckzug: false, bemerkung: false, auftrag: false,
                einsatzziel: false
            )
        )
    }

    func testValuesContainOnlyVisibleFilledFields() {
        let ms = at(2026, 12, 18, 10, 38, 27)
        XCTAssertEqual(
            AtemschutzActionInput.values(
                .druckabfrage, zeitpunktMs: ms, druck: 180, amZiel: true, rueckzug: false,
                bemerkung: " Tür offen ", auftrag: "ignoriert", einsatzziel: ""
            ),
            ["zeitpunkt": "2026-12-18T09:38:27.000Z", "druck": 180, "amZiel": true, "bemerkung": "Tür offen"]
        )
        XCTAssertEqual(
            AtemschutzActionInput.values(
                .abmarsch, zeitpunktMs: ms, druck: 300, amZiel: true, rueckzug: true,
                bemerkung: "x", auftrag: "Innenangriff", einsatzziel: "  "
            ),
            ["zeitpunkt": "2026-12-18T09:38:27.000Z", "druck": 300, "auftrag": "Innenangriff"]
        )
        XCTAssertEqual(
            AtemschutzActionInput.values(
                .bereit, zeitpunktMs: ms, druck: 100, amZiel: true, rueckzug: true, bemerkung: "x", auftrag: "y",
                einsatzziel: "z"
            ),
            [:]
        )
    }

    // MARK: iOS only

    func testReadyWithoutConfirmationNeedsAReturnedTeam() {
        let state = AtemschutzWidgetState(
            firecallId: "c", firecallName: "", generatedAt: 1, canWrite: true, more: 0,
            trupps: [
                AtemschutzWidgetTrupp(id: "t1", name: "A", status: .zurueck),
                AtemschutzWidgetTrupp(id: "t2", name: "B", status: .bereit),
            ]
        )
        guard case let .dispatch(request) = AtemschutzActionInput.bereitCommand(state: state, firecallId: "c", truppId: "t1")
        else { return XCTFail("expected a request") }
        XCTAssertEqual(request.type, "atemschutz")
        XCTAssertEqual(request.action, "bereit")
        XCTAssertEqual(request.targetId, "t1")
        XCTAssertEqual(AtemschutzActionInput.bereitCommand(state: state, firecallId: "c", truppId: "t2"), .targetGone)
        XCTAssertEqual(AtemschutzActionInput.bereitCommand(state: state, firecallId: "x", truppId: "t1"), .targetGone)
        XCTAssertEqual(
            AtemschutzActionInput.bereitCommand(state: nil, firecallId: "c", truppId: "t1"),
            .openPath("/atemschutzueberwachung")
        )
    }
}
