import Foundation

public enum WallClock {
    public static func nowMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1_000) }

    /// `2026-01-31T12:00:00.123Z`, the format the web app writes into `datum`.
    public static func iso(_ ms: Int64) -> String {
        // Built from integers: a `Date` with a fraction could lose one millisecond.
        let millis = ((ms % 1_000) + 1_000) % 1_000
        let seconds = Date(timeIntervalSince1970: Double((ms - millis) / 1_000))
        return formatter.string(from: seconds).dropLast() + String(format: ".%03dZ", Int(millis))
    }

    private static let formatter = ISO8601DateFormatter()
}
