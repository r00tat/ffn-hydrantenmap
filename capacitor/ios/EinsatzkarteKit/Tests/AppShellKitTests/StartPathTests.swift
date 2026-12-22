import XCTest
@testable import AppShellKit

final class StartPathTests: XCTestCase {
    private func resolve(_ server: String?, _ path: String?) -> String? {
        StartPath.resolve(serverURL: server, path: path)?.absoluteString
    }

    func testAppendsThePathToTheServerOrigin() {
        XCTAssertEqual(resolve("https://einsatz.ffnd.at", "/einteilung"), "https://einsatz.ffnd.at/einteilung")
        XCTAssertEqual(resolve("https://einsatz.ffnd.at", "/?start=diary"), "https://einsatz.ffnd.at/?start=diary")
    }

    func testReplacesAnyPathOfTheServerURL() {
        XCTAssertEqual(
            resolve("https://192-168-1-226.nip.io:3000/irgendwo/", "/einteilung"),
            "https://192-168-1-226.nip.io:3000/einteilung"
        )
    }

    func testIgnoresMissingOrForeignPaths() {
        for path in [nil, "", "einteilung", "//evil.example/x", "/\\evil.example"] {
            XCTAssertNil(resolve("https://einsatz.ffnd.at", path))
        }
    }

    func testIgnoresAnInvalidServerURL() {
        XCTAssertNil(resolve(nil, "/einteilung"))
        XCTAssertNil(resolve("not a url", "/einteilung"))
    }
}
