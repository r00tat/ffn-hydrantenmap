import XCTest
@testable import HomeScreenKit

final class DeepLinkTests: XCTestCase {
    private func parse(_ text: String) -> HomeScreenLink? { URL(string: text).flatMap(HomeScreenLink.init(url:)) }

    func testRoundTrip() {
        let links: [HomeScreenLink] = [
            .open(path: "/map?start=assistant"),
            .open(path: "/x?a=1&b=ä+ö#c"),
            .trupp(action: .druckabfrage, firecallId: "c1", truppId: "t1", truppName: "FF Müster & Söhne + 1"),
            .createTrupp(firecallId: "c1"),
            .assignPerson(firecallId: "c1", personId: "p=1"),
            .vehicleCrew(firecallId: "c1", vehicleId: "v 1"),
        ]
        for link in links { XCTAssertEqual(HomeScreenLink(url: link.url), link) }
    }

    func testReadsTheDocumentedForm() {
        XCTAssertEqual(parse("at.ffnd.einsatzkarte://open?path=%2Fmap%3Fstart%3Dassistant"), .open(path: "/map?start=assistant"))
        XCTAssertEqual(
            parse("at.ffnd.einsatzkarte://widget-action?type=atemschutz&action=rueckkehr&firecallId=c&targetId=t"),
            .trupp(action: .rueckkehr, firecallId: "c", truppId: "t", truppName: "")
        )
    }

    func testOnlyOwnPaths() {
        XCTAssertTrue(isOwnPath("/"))
        XCTAssertTrue(isOwnPath("/fahrtenbuch/ffnd/abc"))
        for path in [nil, "", "map", "//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example"] {
            XCTAssertFalse(isOwnPath(path), path ?? "nil")
        }
        XCTAssertNil(parse("at.ffnd.einsatzkarte://open?path=%2F%2Fevil.example"))
        XCTAssertNil(parse("at.ffnd.einsatzkarte://open?path=%2F%5Cevil.example"))
        XCTAssertNil(parse("at.ffnd.einsatzkarte://open?path=https%3A%2F%2Fevil.example"))
    }

    func testIgnoresForeignOrIncompleteLinks() {
        for text in [
            "https://open?path=%2Fmap",
            "at.ffnd.einsatzkarte://open",
            "at.ffnd.einsatzkarte://other?path=%2Fmap",
            "at.ffnd.einsatzkarte://widget-action?type=atemschutz&action=abmarsch&firecallId=c",
            "at.ffnd.einsatzkarte://widget-action?type=atemschutz&action=abmarsch&targetId=t",
            "at.ffnd.einsatzkarte://widget-action?type=atemschutz&action=loeschen&firecallId=c&targetId=t",
            // Actions that would save without a confirmation have no link.
            "at.ffnd.einsatzkarte://widget-action?type=zusagen&action=propose&firecallId=c",
            "at.ffnd.einsatzkarte://widget-action?type=zusagen&action=assign&firecallId=c&targetId=p",
        ] {
            XCTAssertNil(parse(text), text)
        }
    }
}
