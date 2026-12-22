import Foundation
import XCTest
@testable import MeasurementKit

final class CtrlTests: XCTestCase {
    func test_BUTTONS_mask() throws {
        XCTAssertEqual(0x01, Ctrl.BUTTONS.mask)
    }

    func test_CLICKS_mask() throws {
        XCTAssertEqual(0x02, Ctrl.CLICKS.mask)
    }

    func test_DOSE_RATE_ALARM_1_mask() throws {
        XCTAssertEqual(0x04, Ctrl.DOSE_RATE_ALARM_1.mask)
    }

    func test_DOSE_RATE_ALARM_2_mask() throws {
        XCTAssertEqual(0x08, Ctrl.DOSE_RATE_ALARM_2.mask)
    }

    func test_DOSE_RATE_OUT_OF_SCALE_mask() throws {
        XCTAssertEqual(0x10, Ctrl.DOSE_RATE_OUT_OF_SCALE.mask)
    }

    func test_DOSE_ALARM_1_mask() throws {
        XCTAssertEqual(0x20, Ctrl.DOSE_ALARM_1.mask)
    }

    func test_DOSE_ALARM_2_mask() throws {
        XCTAssertEqual(0x40, Ctrl.DOSE_ALARM_2.mask)
    }

    func test_DOSE_OUT_OF_SCALE_mask() throws {
        XCTAssertEqual(0x80, Ctrl.DOSE_OUT_OF_SCALE.mask)
    }

    func test_entry_count_is_8() throws {
        XCTAssertEqual(8, Ctrl.allCases.count)
    }

    func test_all_masks_distinct() throws {
        let masks = Ctrl.allCases.map { $0.mask }
        XCTAssertEqual(masks.count, Set(masks).count)
    }
}
