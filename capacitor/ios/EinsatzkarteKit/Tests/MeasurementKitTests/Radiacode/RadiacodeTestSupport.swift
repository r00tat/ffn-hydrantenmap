import Foundation
import XCTest
@testable import MeasurementKit

// Shared helpers of the Radiacode tests. Values wider than the target are
// truncated, so negative numbers and bit patterns can be passed alike.

func bytes(_ values: Int...) -> [UInt8] { values.map { UInt8(truncatingIfNeeded: $0) } }

func zeros(_ count: Int) -> [UInt8] { [UInt8](repeating: 0, count: count) }

func u16le(_ v: Int) -> [UInt8] { bytes(v, v >> 8) }

func u32le(_ v: Int) -> [UInt8] { bytes(v, v >> 8, v >> 16, v >> 24) }

func f32le(_ v: Float) -> [UInt8] { u32le(Int(v.bitPattern)) }

func ascii(_ s: String) -> [UInt8] { Array(s.utf8) }

/// Kotlin's `0xFFFF0000.toInt()`.
func int32(_ v: Int) -> Int { Int(Int32(truncatingIfNeeded: v)) }

/// Asserts that `body` throws the given error: the case name for
/// `RadiaCodeException` and `WireFormatError`, the class name for transport errors.
func assertThrows(
    _ expected: String,
    messageContains part: String? = nil,
    file: StaticString = #filePath,
    line: UInt = #line,
    _ body: () throws -> Void
) {
    XCTAssertThrowsError(try body(), file: file, line: line) { error in
        let name = error is TransportException
            ? "\(type(of: error))"
            : Mirror(reflecting: error).children.first?.label
        XCTAssertEqual(name, expected, "\(error)", file: file, line: line)
        if let part {
            XCTAssertTrue(
                error.localizedDescription.contains(part), error.localizedDescription, file: file, line: line
            )
        }
    }
}
