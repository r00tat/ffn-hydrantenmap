import Foundation
import XCTest
@testable import MeasurementKit

final class DisplayDirectionTests: XCTestCase {
    func test_AUTO_is_0() throws {
        XCTAssertEqual(0, DisplayDirection.AUTO.value)
    }

    func test_RIGHT_is_1() throws {
        XCTAssertEqual(1, DisplayDirection.RIGHT.value)
    }

    func test_LEFT_is_2() throws {
        XCTAssertEqual(2, DisplayDirection.LEFT.value)
    }

    func test_entry_count_is_3() throws {
        XCTAssertEqual(3, DisplayDirection.allCases.count)
    }
}
