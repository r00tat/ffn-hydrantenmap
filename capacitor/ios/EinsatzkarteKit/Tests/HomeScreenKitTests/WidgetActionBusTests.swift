import XCTest
@testable import HomeScreenKit

/// Port of WidgetActionBusTest.kt.
final class WidgetActionBusTests: XCTestCase {
    /// Keeps the scheduled blocks instead of waiting; `fire` runs them.
    private final class ManualScheduler {
        var scheduled: [(delayMs: Int64, block: () -> Void)] = []
        func fire() {
            let blocks = scheduled
            scheduled = []
            blocks.forEach { $0.block() }
        }
    }

    private final class Recorder {
        struct Result: Equatable {
            let ok: Bool
            let message: String?
        }

        var results: [Result] = []
        var fallbacks = 0
        var callbacks: WidgetActionBus.Callbacks {
            .init(
                onResult: { self.results.append(Result(ok: $0, message: $1)) },
                onFallback: { self.fallbacks += 1 }
            )
        }
    }

    private let scheduler = ManualScheduler()
    private lazy var bus = WidgetActionBus { [scheduler] in scheduler.scheduled.append(($0, $1)) }
    private let recorder = Recorder()

    func testAnswerBeforeTimeoutReportsResultAndNoFallback() {
        bus.dispatch(id: "a1", deliver: { true }, callbacks: recorder.callbacks)
        XCTAssertEqual(scheduler.scheduled.map(\.delayMs), [WidgetActionBus.timeoutMs])
        bus.complete(id: "a1", ok: true, message: "gespeichert")
        scheduler.fire()

        XCTAssertEqual(recorder.results, [.init(ok: true, message: "gespeichert")])
        XCTAssertEqual(recorder.fallbacks, 0)
    }

    func testTimeoutFallsBackOnceAndIgnoresLateAnswer() {
        bus.dispatch(id: "a2", deliver: { true }, callbacks: recorder.callbacks)
        scheduler.fire()
        bus.complete(id: "a2", ok: false, message: "zu spät")
        scheduler.fire()

        XCTAssertEqual(recorder.fallbacks, 1)
        XCTAssertEqual(recorder.results, [])
    }

    func testDispatchWithoutReceiverFallsBackImmediately() {
        bus.dispatch(id: "a3", deliver: { false }, callbacks: recorder.callbacks)

        XCTAssertEqual(recorder.fallbacks, 1)
        XCTAssertEqual(scheduler.scheduled.count, 0)
        bus.complete(id: "a3", ok: true, message: nil)
        XCTAssertEqual(recorder.results, [])
    }

    func testAnswersAreMatchedById() {
        let second = Recorder()
        bus.dispatch(id: "x", deliver: { true }, callbacks: recorder.callbacks)
        bus.dispatch(id: "y", deliver: { true }, callbacks: second.callbacks)
        bus.complete(id: "y", ok: true, message: nil)
        scheduler.fire()

        XCTAssertEqual(recorder.fallbacks, 1)
        XCTAssertEqual(second.results, [.init(ok: true, message: nil)])
        XCTAssertEqual(second.fallbacks, 0)
    }

    func testFallbackOpensThePageOfTheWidget() {
        XCTAssertEqual(WidgetActionRequest.path(forType: "zusagen"), "/einteilung")
        XCTAssertEqual(WidgetActionRequest.path(forType: "atemschutz"), "/atemschutzueberwachung")
        XCTAssertNil(WidgetActionRequest.path(forType: "unbekannt"))
    }

    // MARK: iOS only

    func testAnswerDuringDeliveryCounts() {
        bus.dispatch(
            id: "z",
            deliver: {
                self.bus.complete(id: "z", ok: true, message: nil)
                return true
            },
            callbacks: recorder.callbacks
        )
        scheduler.fire()
        XCTAssertEqual(recorder.results.count, 1)
        XCTAssertEqual(recorder.fallbacks, 0)
    }

    func testRequestMatchesTheTsContract() throws {
        let request = WidgetActionRequest(
            id: "r1", type: "zusagen", firecallId: "c", action: "setVehicle", targetId: "rlf",
            values: ["personIds": ["p1"], "druck": 180, "amZiel": true]
        )
        let data = try JSONSerialization.data(withJSONObject: request.jsonObject, options: .sortedKeys)
        XCTAssertEqual(
            String(decoding: data, as: UTF8.self),
            #"{"action":"setVehicle","firecallId":"c","id":"r1","targetId":"rlf","type":"zusagen","values":{"amZiel":true,"druck":180,"personIds":["p1"]}}"#
        )
    }
}
