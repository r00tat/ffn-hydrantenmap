import XCTest
@testable import HomeScreenKit

/// Port of AtemschutzWidgetModelTest.kt.
final class AtemschutzWidgetModelTests: XCTestCase {
    private let now: Int64 = 1_800_000_000_000
    private let min: Int64 = 60_000

    /// State like `buildAtemschutzWidgetState` (src/common/atemschutzWidget.ts).
    private var fullJson: String {
        """
        {
          "firecallId": "call1",
          "firecallName": "Brand Musterstraße",
          "generatedAt": \(now),
          "canWrite": true,
          "more": 2,
          "trupps": [
            {
              "id": "t1", "name": "FF Muster Trupp 1", "status": "imEinsatz",
              "abmarschAt": \(now - 10 * min), "rueckzugAt": \(now + 14 * min),
              "achtungAt": \(now + 6 * min), "kritischAt": \(now + 11 * min),
              "dringlichkeit": "ok", "druck": 280, "druckAt": \(now - 2 * min),
              "vermutet": 265, "barProMin": 7.5, "ziel": "OG 2", "fortschritt": 35
            },
            { "id": "t2", "name": "FF Muster Trupp 2", "status": "bereit", "druck": 300 },
            { "id": "t3", "name": "Unbekannt", "status": "abgemeldet" },
            { "id": "t4", "name": "FF Muster Trupp 4", "status": "zurueck" }
          ]
        }
        """
    }

    /// Offsets from `now` in minutes.
    private func trupp(
        _ status: TruppStatus = .imEinsatz, id: String = "t", rueckzugAt: Int64? = 14, achtungAt: Int64? = 6,
        kritischAt: Int64? = 11, rueckzugSeit: Int64? = nil, dringlichkeit: WidgetColor? = .ok
    ) -> AtemschutzWidgetTrupp {
        func at(_ offset: Int64?) -> Int64? { offset.map { now + $0 * min } }
        return AtemschutzWidgetTrupp(
            id: id, name: "FF Muster Trupp 1", status: status, rueckzugAt: at(rueckzugAt),
            rueckzugSeit: at(rueckzugSeit), achtungAt: at(achtungAt), kritischAt: at(kritischAt),
            dringlichkeit: dringlichkeit
        )
    }

    private func state(
        _ trupps: AtemschutzWidgetTrupp..., generatedAt: Int64? = nil, firecallId: String = "call1", more: Int = 0
    ) -> AtemschutzWidgetState {
        AtemschutzWidgetState(
            firecallId: firecallId, firecallName: "Brand", generatedAt: generatedAt ?? now, canWrite: true, more: more,
            trupps: trupps
        )
    }

    func testParsesAllFields() throws {
        let state = try XCTUnwrap(AtemschutzWidgetModel.parse(fullJson))
        XCTAssertEqual(state.firecallId, "call1")
        XCTAssertEqual(state.firecallName, "Brand Musterstraße")
        XCTAssertEqual(state.generatedAt, now)
        XCTAssertTrue(state.canWrite)
        XCTAssertEqual(state.more, 2)
        let t1 = state.trupps[0]
        XCTAssertEqual(t1.id, "t1")
        XCTAssertEqual(t1.name, "FF Muster Trupp 1")
        XCTAssertEqual(t1.status, .imEinsatz)
        XCTAssertEqual(t1.abmarschAt, now - 10 * min)
        XCTAssertEqual(t1.rueckzugAt, now + 14 * min)
        XCTAssertEqual(t1.achtungAt, now + 6 * min)
        XCTAssertEqual(t1.kritischAt, now + 11 * min)
        XCTAssertNil(t1.rueckzugSeit)
        XCTAssertEqual(t1.dringlichkeit, .ok)
        XCTAssertEqual(t1.druck, 280)
        XCTAssertEqual(t1.druckAt, now - 2 * min)
        XCTAssertEqual(t1.barProMin, 7.5)
        XCTAssertEqual(t1.vermutet, 265)
        XCTAssertEqual(t1.ziel, "OG 2")
        XCTAssertEqual(t1.fortschritt, 35)
    }

    func testMissingOptionalFieldsAreNil() throws {
        let t2 = try XCTUnwrap(AtemschutzWidgetModel.parse(fullJson)).trupps[1]
        XCTAssertEqual(t2.status, .bereit)
        XCTAssertEqual(t2.druck, 300)
        XCTAssertNil(t2.druckAt)
        XCTAssertNil(t2.barProMin)
        XCTAssertNil(t2.rueckzugAt)
        XCTAssertNil(t2.achtungAt)
        XCTAssertNil(t2.kritischAt)
        XCTAssertNil(t2.dringlichkeit)
        XCTAssertNil(t2.ziel)
        XCTAssertNil(t2.fortschritt)
    }

    func testZeroStaysDistinctFromMissing() throws {
        let state = try XCTUnwrap(AtemschutzWidgetModel.parse(
            """
            {"firecallId":"c","generatedAt":1,"canWrite":false,"more":0,
             "trupps":[{"id":"a","name":"A","status":"zurueck","druck":0,"fortschritt":0}]}
            """
        ))
        XCTAssertEqual(state.trupps[0].druck, 0)
        XCTAssertEqual(state.trupps[0].fortschritt, 0)
        XCTAssertNil(state.trupps[0].druckAt)
    }

    func testDropsRowsWithUnknownStatus() throws {
        let state = try XCTUnwrap(AtemschutzWidgetModel.parse(fullJson))
        XCTAssertEqual(state.trupps.map(\.id), ["t1", "t2", "t4"])
    }

    func testBrokenJsonIsNil() {
        XCTAssertNil(AtemschutzWidgetModel.parse("{not json"))
        XCTAssertNil(AtemschutzWidgetModel.parse(""))
        XCTAssertNil(AtemschutzWidgetModel.parse(nil))
        XCTAssertNil(AtemschutzWidgetModel.parse(#"{"trupps":[]}"#)) // without a firecall
    }

    func testColorFollowsTheThresholds() {
        let t = trupp()
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now), .ok)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 6 * min), .achtung)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 10 * min), .achtung)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 11 * min), .kritisch)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 14 * min), .ueberschritten)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 30 * min), .ueberschritten)
    }

    func testColorAfterRetreatIsTheDeliveredUrgency() {
        let t = trupp(achtungAt: nil, kritischAt: nil, rueckzugSeit: -1, dringlichkeit: .kritisch)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now), .kritisch)
        XCTAssertEqual(AtemschutzWidgetModel.color(of: t, at: now + 60 * min), .kritisch)
    }

    func testColorIsNeutralWhenNotDeployed() {
        for status in TruppStatus.allCases where status != .imEinsatz {
            XCTAssertEqual(AtemschutzWidgetModel.color(of: trupp(status), at: now), .neutral)
        }
    }

    func testNextColorChangeIsTheSmallestFutureThreshold() {
        let a = trupp(rueckzugAt: 14, achtungAt: 6, kritischAt: 11)
        let b = trupp(rueckzugAt: 7, achtungAt: -1, kritischAt: 4)
        let retreating = trupp(rueckzugAt: 1, achtungAt: nil, kritischAt: nil, rueckzugSeit: -1)
        let ready = trupp(.bereit, achtungAt: 1)
        XCTAssertEqual(AtemschutzWidgetModel.nextColorChange(state(a, b, retreating, ready), nowMs: now), now + 4 * min)
        XCTAssertEqual(AtemschutzWidgetModel.nextColorChange(state(a, b), nowMs: now + 4 * min), now + 6 * min)
    }

    func testNextColorChangeWithoutFutureValueIsNil() {
        let past = trupp(rueckzugAt: -1, achtungAt: -3, kritischAt: -2)
        XCTAssertNil(AtemschutzWidgetModel.nextColorChange(state(past), nowMs: now))
        XCTAssertNil(AtemschutzWidgetModel.nextColorChange(state(), nowMs: now))
    }

    func testNextRenderIncludesTheMomentTheStandTurnsStale() {
        let past = trupp(rueckzugAt: -1, achtungAt: -3, kritischAt: -2)
        XCTAssertEqual(AtemschutzWidgetModel.nextRender(state(past), nowMs: now), now + 15 * min)
        XCTAssertEqual(AtemschutzWidgetModel.nextRender(state(trupp()), nowMs: now), now + 6 * min)
        XCTAssertNil(AtemschutzWidgetModel.nextRender(state(past), nowMs: now + 15 * min))
    }

    private func estimating(
        vermutet: Int? = 265, barProMin: Double? = 7.5, status: TruppStatus = .imEinsatz
    ) -> AtemschutzWidgetTrupp {
        var result = trupp(status)
        result.druck = 280
        result.druckAt = now - 2 * min
        result.vermutet = vermutet
        result.barProMin = barProMin
        return result
    }

    private func estimated(_ trupp: AtemschutzWidgetTrupp, at time: Int64) -> Int? {
        AtemschutzWidgetModel.estimatedDruck(trupp, generatedAt: now, nowMs: time)
    }

    func testEstimatedPressureContinuesFromTheEstimateAtGeneratedAt() {
        // 265 bar at `generatedAt`, 7.5 bar/min → 250 bar after 2 min.
        XCTAssertEqual(estimated(estimating(), at: now), 265)
        XCTAssertEqual(estimated(estimating(), at: now + 2 * min), 250)
        // Never below 0, and nothing is deducted before `generatedAt` (clock of the device).
        XCTAssertEqual(estimated(estimating(), at: now + 60 * min), 0)
        XCTAssertEqual(estimated(estimating(), at: now - min), 265)
    }

    func testEstimateStaysDuringAPause() {
        XCTAssertEqual(estimated(estimating(barProMin: nil), at: now + 10 * min), 265)
    }

    func testNoEstimateWithoutValueOrDeployment() {
        XCTAssertNil(estimated(estimating(vermutet: nil), at: now))
        XCTAssertNil(estimated(estimating(status: .zurueck), at: now))
    }

    func testNextRenderAtTheRefreshIntervalWhileAPressureIsEstimated() {
        var far = trupp(rueckzugAt: 50, achtungAt: 30, kritischAt: 40)
        far.vermutet = 265
        far.barProMin = 7.5
        XCTAssertEqual(
            AtemschutzWidgetModel.nextRender(state(far), nowMs: now), now + AtemschutzWidgetModel.estimateRefreshMs
        )
        // Without a consumption (pause) the old interval remains: here "Stand" turns orange after 15 min.
        far.barProMin = nil
        XCTAssertEqual(AtemschutzWidgetModel.nextRender(state(far), nowMs: now), now + 15 * min)
    }

    func testStaleFifteenMinutesAfterGeneratedAt() {
        XCTAssertFalse(AtemschutzWidgetModel.isStale(state(), nowMs: now + 15 * min - 1))
        XCTAssertTrue(AtemschutzWidgetModel.isStale(state(), nowMs: now + 15 * min))
    }

    func testActionsPerStatus() {
        XCTAssertEqual(AtemschutzWidgetModel.actions(for: trupp(.bereit), canWrite: true), [.abmarsch])
        XCTAssertEqual(AtemschutzWidgetModel.actions(for: trupp(.zugeteilt), canWrite: true), [.abmarsch])
        XCTAssertEqual(AtemschutzWidgetModel.actions(for: trupp(.imEinsatz), canWrite: true), [.druckabfrage, .rueckkehr])
        XCTAssertEqual(AtemschutzWidgetModel.actions(for: trupp(.zurueck), canWrite: true), [.bereit])
        for status in TruppStatus.allCases {
            XCTAssertTrue(AtemschutzWidgetModel.actions(for: trupp(status), canWrite: false).isEmpty)
        }
    }

    func testActionWireNamesMatchTheTsContract() {
        // src/common/widgetAction.ts, ATEMSCHUTZ_WIDGET_ACTIONS
        XCTAssertEqual(TruppAction.allCases.map(\.rawValue), ["abmarsch", "druckabfrage", "rueckkehr", "bereit"])
        XCTAssertEqual(TruppAction(rawValue: "bereit"), .bereit)
        XCTAssertNil(TruppAction(rawValue: "open"))
    }

    private func accepts(
        _ reported: String?, _ current: AtemschutzWidgetState?, _ incoming: AtemschutzWidgetState
    ) -> Bool {
        AtemschutzWidgetModel.acceptsPush(reportedFirecallId: reported, current: current, incoming: incoming)
    }

    func testPushOfAnotherFirecallIsDiscarded() {
        let incoming = state(firecallId: "other")
        XCTAssertFalse(accepts("call1", state(), incoming))
        XCTAssertFalse(accepts("call1", nil, incoming))
        XCTAssertFalse(accepts(nil, state(), incoming))
        XCTAssertTrue(accepts(nil, nil, incoming))
    }

    func testOlderPushOfTheSameFirecallIsDiscarded() {
        let current = state(generatedAt: now)
        XCTAssertFalse(accepts("call1", current, state(generatedAt: now - 1)))
        XCTAssertTrue(accepts("call1", current, state(generatedAt: now)))
        XCTAssertTrue(accepts("call1", current, state(generatedAt: now + 1)))
    }

    func testRevokeClearsOnlyTheAffectedFirecall() {
        func revokes(_ reported: String?, _ current: AtemschutzWidgetState?, _ id: String) -> Bool {
            AtemschutzWidgetModel.revokes(reportedFirecallId: reported, current: current, firecallId: id)
        }
        XCTAssertTrue(revokes("call1", state(), "call1"))
        XCTAssertTrue(revokes(nil, nil, "call1"))
        XCTAssertFalse(revokes("call2", state(firecallId: "call2"), "call1"))
        XCTAssertTrue(revokes("call2", state(firecallId: "call2"), ""))
    }

    // MARK: iOS only

    func testTimelineContainsEveryColorChangeAndTheStaleLimit() {
        var t = trupp()
        t.vermutet = 265
        t.barProMin = 7.5
        let dates = AtemschutzWidgetModel.timeline(state(t), nowMs: now)
        XCTAssertEqual(dates.first, now)
        XCTAssertEqual(dates, dates.sorted())
        XCTAssertEqual(Set(dates).count, dates.count)
        for offset in [6, 11, 14, 15] as [Int64] { XCTAssertTrue(dates.contains(now + offset * min)) }
        // 265 bar at 7.5 bar/min last 35 min; afterwards nothing changes any more.
        XCTAssertGreaterThanOrEqual(dates.last!, now + 35 * min)
        XCTAssertLessThan(dates.last!, now + 40 * min)
    }

    func testTimelineIsBoundedAndKeepsLateColorChanges() {
        var t = trupp(rueckzugAt: 400, achtungAt: 300, kritischAt: 350)
        t.vermutet = 300
        t.barProMin = 0.1
        let dates = AtemschutzWidgetModel.timeline(state(t), nowMs: now)
        XCTAssertLessThan(dates.count, 80)
        XCTAssertEqual(Array(dates.suffix(3)), [now + 300 * min, now + 350 * min, now + 400 * min])
    }

    func testVisibleRanksDeployedTeamsByTheColorAtThatTime() {
        let first = trupp(id: "a", rueckzugAt: 40, achtungAt: 20, kritischAt: 30)
        let second = trupp(id: "b", rueckzugAt: 14, achtungAt: 6, kritischAt: 11)
        let waiting = trupp(.bereit, id: "c")
        let s = state(first, second, waiting)
        XCTAssertEqual(AtemschutzWidgetModel.visible(s, nowMs: now, capacity: 3, capacityWithMore: 2).trupps.map(\.id), ["a", "b", "c"])
        let later = AtemschutzWidgetModel.visible(s, nowMs: now + 12 * min, capacity: 2, capacityWithMore: 1)
        XCTAssertEqual(later.trupps.map(\.id), ["b"])
        XCTAssertEqual(later.hidden, 2)
    }

    func testVisibleCountsTheTeamsTheServerLeftOut() {
        let s = state(trupp(id: "a"), trupp(id: "b"), more: 3)
        let all = AtemschutzWidgetModel.visible(s, nowMs: now, capacity: 2, capacityWithMore: 2)
        XCTAssertEqual(all.trupps.count, 2)
        XCTAssertEqual(all.hidden, 3)
        let cut = AtemschutzWidgetModel.visible(s, nowMs: now, capacity: 2, capacityWithMore: 1)
        XCTAssertEqual(cut.trupps.count, 1)
        XCTAssertEqual(cut.hidden, 4)
        XCTAssertEqual(AtemschutzWidgetModel.visible(s, nowMs: now, capacity: 0, capacityWithMore: 0).hidden, 5)
    }

    func testDetailShowsTheEstimateBeforeTheMeasurement() {
        let utc = TimeZone(identifier: "UTC")!
        var t = estimating()
        t.ziel = "OG 2"
        let time = AtemschutzActionInput.formatTime(now - 2 * min, zone: utc)
        XCTAssertEqual(
            AtemschutzWidgetModel.detail(t, generatedAt: now, nowMs: now, timeZone: utc),
            "≈ 265 bar (280 bar um \(time)) · OG 2"
        )
        t.status = .zurueck
        XCTAssertEqual(
            AtemschutzWidgetModel.detail(t, generatedAt: now, nowMs: now, timeZone: utc), "280 bar (\(time)) · OG 2"
        )
        XCTAssertEqual(
            AtemschutzWidgetModel.detail(
                AtemschutzWidgetTrupp(id: "x", name: "", status: .bereit, druck: 300), generatedAt: now, nowMs: now
            ),
            "300 bar"
        )
    }
}
