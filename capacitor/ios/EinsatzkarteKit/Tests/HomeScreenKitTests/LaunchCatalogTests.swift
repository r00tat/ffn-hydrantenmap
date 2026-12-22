import XCTest
@testable import HomeScreenKit

final class LaunchCatalogTests: XCTestCase {
    private var suite = ""
    private var defaults: UserDefaults!
    private var store: LaunchCatalogStore!

    override func setUp() {
        suite = "HomeScreenKitTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
        store = LaunchCatalogStore(defaults: defaults)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
    }

    private func item(_ id: String, _ label: String) -> LaunchMenuItem {
        LaunchMenuItem(id: id, label: label, path: "/x", iconPath: nil)
    }

    func testTargetsMatchTheCatalogOfTheWebApp() throws {
        var root = URL(fileURLWithPath: #filePath)
        for _ in 0..<6 { root.deleteLastPathComponent() }
        guard let source = try? String(contentsOf: root.appending(path: "src/common/launchTargets.ts"), encoding: .utf8)
        else { throw XCTSkip("package copied out of the repository") }
        let entries = source.matches(of: #/id: '([^']+)',[^}]*?shortName: '([^']+)',[^}]*?path: '([^']+)'/#)
        XCTAssertEqual(LaunchTarget.all.map(\.id), entries.map { String($0.1) })
        XCTAssertEqual(LaunchTarget.all.map(\.label), entries.map { String($0.2) })
        XCTAssertEqual(LaunchTarget.all.map(\.path), entries.map { String($0.3) })
    }

    func testIconsOfTheTargetsAreReadable() {
        for target in LaunchTarget.all { XCTAssertNotNil(target.iconPath.flatMap(SVGPath.parse), target.id) }
    }

    func testParseDropsWhatDoesNotFit() {
        let sections = LaunchCatalogStore.parse([
            ["title": "A", "items": [
                ["id": "menu:a", "label": "A", "path": "/a", "iconPath": "M0 0h1"],
                ["id": "menu:b", "label": "B", "path": "//evil.example"],
                ["id": "", "label": "C", "path": "/c"],
                ["id": "menu:d", "path": "/d"],
            ]],
            ["title": "leer", "items": []],
            "x",
        ])
        XCTAssertEqual(sections, [LaunchMenuSection(title: "A", items: [
            LaunchMenuItem(id: "menu:a", label: "A", path: "/a", iconPath: "M0 0h1"),
        ])])
        XCTAssertEqual(LaunchCatalogStore.parse(nil), [])
    }

    func testChosenItemsSurviveANewMenuAndTakeTheNewName() {
        store.saveMenu([LaunchMenuSection(title: "S", items: [item("menu:a", "Alt"), item("menu:b", "B")])])
        store.saveMenu([LaunchMenuSection(title: "S", items: [item("menu:a", "New")])])
        XCTAssertEqual(store.item(id: "menu:a")?.label, "New")
        XCTAssertEqual(store.item(id: "menu:b")?.label, "B")
        XCTAssertNil(store.item(id: "menu:c"))
        XCTAssertEqual(store.menu().flatMap(\.items).map(\.id), ["menu:a"])
    }

    func testSectionsOfferTheFixedTargetsUntilTheMenuArrives() {
        XCTAssertEqual(store.sections().map { $0.items.map(\.id) }, [
            ["assistant", "diary"], ["map", "einteilung", "fahrtenbuch", "lager"],
        ])
        store.saveMenu([LaunchMenuSection(title: "S", items: [item("menu:a", "A")])])
        store.pin(id: "v1", label: "RLF", path: "/fahrtenbuch/ffnd/v1")
        XCTAssertEqual(store.sections().map { $0.items.map(\.id) }, [["assistant", "diary"], ["pin:v1"], ["menu:a"]])
    }

    func testPinningAgainReplacesAndForeignPathsAreRefused() {
        XCTAssertTrue(store.pin(id: "v1", label: "RLF", path: "/fahrtenbuch/ffnd/v1"))
        XCTAssertTrue(store.pin(id: "v1", label: "RLF 2", path: "/fahrtenbuch/ffnd/v1"))
        XCTAssertFalse(store.pin(id: "v2", label: "X", path: "//evil.example"))
        XCTAssertFalse(store.pin(id: "", label: "X", path: "/x"))
        XCTAssertEqual(store.pinned().map(\.label), ["RLF 2"])
        XCTAssertEqual(store.item(id: "pin:v1")?.iconPath, LaunchTarget.all.first { $0.id == "fahrtenbuch" }?.iconPath)
    }
}
