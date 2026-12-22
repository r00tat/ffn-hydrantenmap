import XCTest
@testable import AppShellKit

final class ServerURLPolicyTests: XCTestCase {
    func testAcceptsHTTPAndHTTPS() {
        XCTAssertTrue(ServerURLPolicy.isValidHTTPURL("https://einsatz.ffnd.at"))
        XCTAssertTrue(ServerURLPolicy.isValidHTTPURL("http://192-168-1-226.nip.io:3000"))
        XCTAssertTrue(ServerURLPolicy.isValidHTTPURL("  https://einsatz.ffnd.at/path  "))
    }

    func testRejectsEverythingElse() {
        for value in [nil, "", "   ", "einsatz.ffnd.at", "www.example.com/foo", "ftp://einsatz.ffnd.at",
                      "javascript:alert(1)", "https://", "not a url"] {
            XCTAssertFalse(ServerURLPolicy.isValidHTTPURL(value), String(describing: value))
        }
    }

    func testVerdicts() {
        XCTAssertEqual(ServerURLPolicy.evaluate(nil), .unset)
        XCTAssertEqual(ServerURLPolicy.evaluate("  "), .unset)
        XCTAssertEqual(ServerURLPolicy.evaluate(" https://einsatz-dev.ffnd.at "), .usable("https://einsatz-dev.ffnd.at"))
        XCTAssertEqual(ServerURLPolicy.evaluate("https://localhost:3000"), .usable("https://localhost:3000"))
        XCTAssertEqual(ServerURLPolicy.evaluate("einsatz.ffnd.at"), .malformed)
        XCTAssertEqual(ServerURLPolicy.evaluate("https://example.com"), .foreignDomain("example.com"))
    }

    func testAppBoundMatchesWholeLabelsOnly() {
        XCTAssertTrue(ServerURLPolicy.isAppBound(host: "ffnd.at"))
        XCTAssertTrue(ServerURLPolicy.isAppBound(host: "Einsatz.FFND.at"))
        XCTAssertFalse(ServerURLPolicy.isAppBound(host: "evilffnd.at"))
        XCTAssertFalse(ServerURLPolicy.isAppBound(host: "ffnd.at.example.com"))
    }

    func testForeignDevelopmentServersStayOutside() {
        for serverHost in ["einsatz.ffnd.at", "localhost", nil] {
            XCTAssertFalse(ServerURLPolicy.mayNavigateInApp(host: "1-2-3-4.NIP.io", serverHost: serverHost))
        }
        XCTAssertTrue(ServerURLPolicy.mayNavigateInApp(host: "1-2-3-4.nip.io", serverHost: "10-0-0-1.nip.io"))
        XCTAssertTrue(ServerURLPolicy.mayNavigateInApp(host: "einsatz.ffnd.at", serverHost: "einsatz.ffnd.at"))
    }

    func testInvalidCertificatesOnlyOnDevelopmentHosts() {
        XCTAssertTrue(ServerURLPolicy.mayAcceptInvalidCertificate(host: "10-0-0-1.nip.io", settingEnabled: true))
        XCTAssertTrue(ServerURLPolicy.mayAcceptInvalidCertificate(host: "localhost", settingEnabled: true))
        XCTAssertFalse(ServerURLPolicy.mayAcceptInvalidCertificate(host: "10-0-0-1.nip.io", settingEnabled: false))
        XCTAssertFalse(ServerURLPolicy.mayAcceptInvalidCertificate(host: "einsatz.ffnd.at", settingEnabled: true))
    }
}
