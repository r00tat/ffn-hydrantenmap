import XCTest
@testable import HomeScreenKit

/// Port of AtemschutzCreateInputTest.kt.
final class AtemschutzCreateInputTests: XCTestCase {
    func testParsesHints() {
        let hints = AtemschutzCreateInput.parseHints(
            #"{"names":["Max Muster","Eva Beispiel"],"feuerwehren":["FF Muster"],"einheiten":["TLF"],"einheit":"TLF"}"#
        )
        XCTAssertEqual(hints.names, ["Max Muster", "Eva Beispiel"])
        XCTAssertEqual(hints.feuerwehren, ["FF Muster"])
        XCTAssertEqual(hints.einheiten, ["TLF"])
        XCTAssertEqual(hints.einheit, "TLF")
    }

    func testMissingOrBrokenHintsAreEmpty() {
        XCTAssertEqual(AtemschutzCreateInput.parseHints(nil), AtemschutzHints())
        XCTAssertEqual(AtemschutzCreateInput.parseHints("{kaputt"), AtemschutzHints())
    }

    func testValuesTrimAndDropEmptyNames() {
        XCTAssertEqual(
            AtemschutzCreateInput.values(
                truppName: " Trupp 3 ", feuerwehr: " FF Muster ", names: [" Max Muster ", "", "  "], einheit: " "
            ),
            .ok(["truppName": "Trupp 3", "feuerwehr": "FF Muster", "mitglieder": ["Max Muster"]])
        )
    }

    func testRequiresFeuerwehrAndOneName() {
        XCTAssertEqual(
            AtemschutzCreateInput.values(truppName: nil, feuerwehr: " ", names: ["Max"], einheit: nil),
            .missingFeuerwehr
        )
        XCTAssertEqual(
            AtemschutzCreateInput.values(truppName: nil, feuerwehr: "FF", names: [" ", ""], einheit: nil),
            .missingNames
        )
    }

    func testDefaultFeuerwehrIsTheFirstHint() {
        XCTAssertEqual(
            AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints(feuerwehren: ["FF Muster", "FF B"])), "FF Muster"
        )
        XCTAssertNil(AtemschutzCreateInput.defaultFeuerwehr(AtemschutzHints()))
    }

    // MARK: iOS only

    func testSuggestionsMatchTheStartOfAWord() {
        let names = ["Max Muster", "Eva Beispiel", "Musa Test"]
        XCTAssertEqual(AtemschutzCreateInput.suggestions(names, for: "mus"), ["Max Muster", "Musa Test"])
        XCTAssertEqual(AtemschutzCreateInput.suggestions(names, for: "m"), [])
        XCTAssertEqual(AtemschutzCreateInput.suggestions(names, for: "max muster"), [])
        XCTAssertEqual(AtemschutzCreateInput.suggestions(["TLF", "RLF"], for: "", minLength: 0), ["TLF", "RLF"])
    }
}
