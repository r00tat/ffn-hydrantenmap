import CoreGraphics
import XCTest
@testable import HomeScreenKit

final class SVGPathTests: XCTestCase {
    private func box(_ data: String, file: StaticString = #filePath, line: UInt = #line) throws -> CGRect {
        try XCTUnwrap(SVGPath.parse(data), file: file, line: line).boundingBoxOfPath
    }

    private func assertBox(
        _ data: String, _ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat, accuracy: CGFloat = 0.02,
        file: StaticString = #filePath, line: UInt = #line
    ) throws {
        let actual = try box(data, file: file, line: line)
        XCTAssertEqual(actual.minX, x, accuracy: accuracy, "x", file: file, line: line)
        XCTAssertEqual(actual.minY, y, accuracy: accuracy, "y", file: file, line: line)
        XCTAssertEqual(actual.width, width, accuracy: accuracy, "width", file: file, line: line)
        XCTAssertEqual(actual.height, height, accuracy: accuracy, "height", file: file, line: line)
    }

    private func end(_ data: String) throws -> CGPoint { try XCTUnwrap(SVGPath.parse(data)).currentPoint }

    func testLinesAbsoluteAndRelative() throws {
        try assertBox("M3 5H19V21H3z", 3, 5, 16, 16)
        try assertBox("m3 5h16v16h-16z", 3, 5, 16, 16)
        try assertBox("M1 1L4 5 2 8", 1, 1, 3, 7)
        XCTAssertEqual(try end("M1 1l4 5 2 8"), CGPoint(x: 7, y: 14))
        // Further pairs after a move are lines, relative after `m`.
        XCTAssertEqual(try end("m1 1 2 3 4 5"), CGPoint(x: 7, y: 9))
    }

    func testCompactNumbers() throws {
        XCTAssertEqual(try end("M.5.5l1.5-.5.5.25"), CGPoint(x: 2.5, y: 0.25))
        XCTAssertEqual(try end("M1e1,2E+1L-1.5e-1 5."), CGPoint(x: -0.15, y: 5))
    }

    func testRelativeMoveAfterCloseStartsAtTheSubpathStart() throws {
        XCTAssertEqual(try end("M2 2h4v4zm1 1h1"), CGPoint(x: 4, y: 3))
    }

    func testCurvesAndTheirReflection() throws {
        let full = try box("M0 0C0 10 10 10 10 0C10 -10 20 -10 20 0")
        XCTAssertEqual(try box("M0 0C0 10 10 10 10 0S20 -10 20 0"), full)
        XCTAssertEqual(try box("m0 0c0 10 10 10 10 0s10 -10 10 0"), full)
        let quad = try box("M0 0Q5 10 10 0Q15 -10 20 0")
        XCTAssertEqual(try box("M0 0Q5 10 10 0T20 0"), quad)
        XCTAssertEqual(try box("m0 0q5 10 10 0t10 0"), quad)
        // Without a preceding curve the current point is the control point.
        try assertBox("M0 0S10 0 10 0", 0, 0, 10, 0)
        try assertBox("M0 0T10 0", 0, 0, 10, 0)
    }

    func testArcs() throws {
        // Circle of Android's shortcut icons.
        try assertBox("M24,2a22,22 0,1 1,0 44a22,22 0,1 1,0 -44z", 2, 2, 44, 44)
        // The sweep flag decides the side, the large arc flag the size.
        try assertBox("M0 0A5 5 0 0 1 10 0", 0, -5, 10, 5)
        try assertBox("M0 0A5 5 0 0 0 10 0", 0, 0, 10, 5)
        try assertBox("M10 0A10 10 0 1 1 0 -10", -10, -10, 20, 20)
        try assertBox("M10 0A10 10 0 0 0 0 -10", 0, -10, 10, 10)
        // Radii that are too small are scaled, radius 0 is a line.
        try assertBox("M0 0A1 1 0 0 1 10 0", 0, -5, 10, 5)
        try assertBox("M0 0A0 5 0 0 1 10 0", 0, 0, 10, 0)
        // Rotated by 90°: the radii swap.
        try assertBox("M0 0A5 2 90 0 1 4 0", 0, -5, 4, 5)
    }

    func testCompactArcFlags() throws {
        XCTAssertEqual(try end("M0 0a1 1 0 012 0"), CGPoint(x: 2, y: 0))
        XCTAssertEqual(try end("M0 0a1 1 0 10.5.5"), CGPoint(x: 0.5, y: 0.5))
    }

    func testUnreadablePathsAreNil() {
        for data in ["", "  ", "1 2", "L1 1", "M1", "M1 x", "M0 0a1 1 0 2 0 1 1", "M0 0z5", "M0 0L1-", "M0 0B1 1"] {
            XCTAssertNil(SVGPath.parse(data), data)
        }
    }

    func testMissingIconFallsBack() {
        XCTAssertEqual(SVGPath.icon(nil), SVGPath.icon("kaputt"))
        XCTAssertFalse(SVGPath.icon(nil).isEmpty)
    }
}
