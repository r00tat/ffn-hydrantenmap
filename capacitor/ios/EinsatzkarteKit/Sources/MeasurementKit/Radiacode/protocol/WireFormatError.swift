import Foundation

/// Malformed device data. Stands in for the `IllegalStateException` (under-read)
/// and `IllegalArgumentException` (invalid value) of the Kotlin code.
public enum WireFormatError: Error, Equatable, LocalizedError {
    case IllegalState(String)
    case IllegalArgument(String)

    public var message: String {
        switch self {
        case .IllegalState(let m), .IllegalArgument(let m): return m
        }
    }

    public var errorDescription: String? { message }
}
