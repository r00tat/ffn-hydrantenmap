import XCTest
@testable import HomeScreenKit

final class StoreTests: XCTestCase {
    private var suite = ""
    private var defaults: UserDefaults!

    override func setUp() {
        suite = "HomeScreenKitTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
    }

    private func atemschutz(_ id: String, _ generatedAt: Int) -> String {
        #"{"firecallId":"\#(id)","generatedAt":\#(generatedAt),"trupps":[]}"#
    }

    private func zusagen(_ id: String, _ generatedAt: Int, alarmAt: Int = 1) -> String {
        #"{"firecallId":"\#(id)","alarmAt":\#(alarmAt),"generatedAt":\#(generatedAt)}"#
    }

    private func push(_ type: String, _ id: String, _ payload: String, revoked: String = "") {
        WidgetPush(userInfo: ["type": type, "firecallId": id, "payload": payload, "revoked": revoked])?
            .apply(defaults: defaults)
    }

    func testAtemschutzPushFollowsTheFirecallOfTheApp() {
        let store = AtemschutzWidgetStore(defaults: defaults)
        XCTAssertTrue(store.save(atemschutz("a", 10)))
        push("atemschutz", "a", atemschutz("a", 9))
        push("atemschutz", "b", atemschutz("b", 20))
        push("atemschutz", "x", atemschutz("a", 30)) // envelope and payload differ
        push("atemschutz", "a", "{broken")
        XCTAssertEqual(store.load()?.generatedAt, 10)
        push("atemschutz", "a", atemschutz("a", 11))
        XCTAssertEqual(store.load()?.generatedAt, 11)
        push("atemschutz", "b", "", revoked: "1")
        XCTAssertNotNil(store.load())
        push("atemschutz", "a", "", revoked: "1")
        XCTAssertNil(store.load())
        // After the revocation any firecall counts again.
        push("atemschutz", "b", atemschutz("b", 1))
        XCTAssertEqual(store.load()?.firecallId, "b")
        XCTAssertFalse(store.save("{broken"))
        XCTAssertTrue(store.saveHints(#"{"names":["Max Muster"]}"#))
        store.clear()
        XCTAssertNil(store.load())
        XCTAssertEqual(store.loadHints(), AtemschutzHints())
    }

    func testZusagenPushFollowsTheLatestAlarm() {
        let store = ZusagenWidgetStore(defaults: defaults)
        XCTAssertTrue(store.save(zusagen("a", 10, alarmAt: 5)))
        push("zusagen", "b", zusagen("b", 20, alarmAt: 4))
        XCTAssertEqual(store.load()?.firecallId, "a")
        push("zusagen", "b", zusagen("b", 20, alarmAt: 6))
        XCTAssertEqual(store.load()?.firecallId, "b")
        push("zusagen", "a", "", revoked: "1")
        XCTAssertNotNil(store.load())
        push("zusagen", "b", "", revoked: "1")
        XCTAssertNil(store.load())
    }

    func testOtherMessagesAreNotForTheWidgets() {
        XCTAssertNil(WidgetPush(userInfo: ["type": "atemschutzWarnung"]))
        XCTAssertNil(WidgetPush(userInfo: ["aps": ["alert": "x"]]))
    }

    func testEinsatzRoundTrip() {
        let store = EinsatzWidgetStore(defaults: defaults)
        XCTAssertNil(store.load())
        XCTAssertNil(store.firestoreDb)
        let data = EinsatzWidgetData(id: "x", name: "T1", description: "d", dateMs: 5, updatedAtMs: 7)
        store.save(data)
        store.firestoreDb = ""
        XCTAssertEqual(store.load(), data)
        XCTAssertEqual(store.firestoreDb, "")
    }

    func testDeviceKeepsItsIdAndReportsChangesOnce() {
        let store = WidgetDeviceStore(defaults: defaults)
        XCTAssertEqual(store.installationId(), WidgetDeviceStore(defaults: defaults).installationId())
        XCTAssertTrue(store.saveToken("abc"))
        XCTAssertFalse(store.saveToken("abc"))
        XCTAssertEqual(store.token, "abc")
        XCTAssertTrue(store.saveToken(nil))
        XCTAssertEqual(store.token, "")

        XCTAssertTrue(store.updateWidgets(kinds: ["zusagen", "einsatz", "atemschutz", "zusagen"]).changed)
        XCTAssertEqual(store.widgets, ["atemschutz", "zusagen"])
        XCTAssertFalse(store.updateWidgets(kinds: ["atemschutz", "zusagen"]).changed)
        let removal = store.updateWidgets(kinds: ["atemschutz"])
        XCTAssertTrue(removal.changed)
        XCTAssertEqual(removal.removed, ["zusagen"])
    }
}
