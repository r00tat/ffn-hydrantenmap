import Foundation

/// Weather fields for the measuring points of both recorders. The web page loads
/// them (`useStationWeather.ts`); when it sleeps in the background, the last
/// ones apply until they expire.
public enum TrackWeather {
    private static let lock = NSLock()
    private static var entry: (fields: [String: Any], expiresAtMs: Int64)?

    public static func set(_ fields: [String: Any], expiresAtMs: Int64) {
        lock.lock()
        defer { lock.unlock() }
        entry = (fields.mapValues(integral), expiresAtMs)
    }

    public static func fields(nowMs: Int64 = WallClock.nowMs()) -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        guard let entry, nowMs <= entry.expiresAtMs else { return [:] }
        return entry.fields
    }

    /// WebKit hands over every number as a double. Whole numbers become
    /// integers again, so Firestore stores the same type as on Android.
    private static func integral(_ value: Any) -> Any {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              let whole = Int64(exactly: number.doubleValue) else { return value }
        return whole
    }
}
