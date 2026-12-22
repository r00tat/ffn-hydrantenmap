import Foundation

/// What the Einsatz widget knows about the latest firecall: from the open app
/// (`updateEinsatz`, times already in milliseconds) or from Firestore
/// (`EinsatzWidgetRefresher`, times as text, read by `FirecallTimeParser`).
public struct EinsatzWidgetData: Codable, Equatable {
    public let id: String
    public let name: String
    /// `einsatz`, `uebung` or `sonstiges` (Firecall.art).
    public let art: String
    public let description: String
    public let dateMs: Int64?
    public let abrueckenMs: Int64?
    /// When the widget received this state.
    public let updatedAtMs: Int64

    public init(
        id: String, name: String, art: String = "einsatz", description: String = "",
        dateMs: Int64? = nil, abrueckenMs: Int64? = nil, updatedAtMs: Int64
    ) {
        self.id = id
        self.name = name
        self.art = art
        self.description = description
        self.dateMs = dateMs
        self.abrueckenMs = abrueckenMs
        self.updatedAtMs = updatedAtMs
    }
}

public enum EinsatzPhase { case running, ended }

public enum EinsatzWidgetModel {
    /// Many firecalls never get an "Abrücken"; without a limit the last of
    /// them would be shown as running for weeks.
    public static let runningLimitMs: Int64 = 24 * 60 * 60 * 1000

    public static func phase(_ data: EinsatzWidgetData, nowMs: Int64) -> EinsatzPhase {
        guard data.abrueckenMs == nil, let date = data.dateMs else { return .ended }
        return nowMs - date < runningLimitMs ? .running : .ended
    }

    /// "45 min", "2 h 05 min".
    public static func formatDuration(_ durationMs: Int64) -> String {
        let total = max(durationMs, 0) / 60_000
        let hours = total / 60
        let minutes = total % 60
        return hours == 0 ? "\(minutes) min" : String(format: "%d h %02d min", Int(hours), Int(minutes))
    }

    /// "14:32" on the same day, otherwise "17.12. 14:32".
    public static func formatAlarmTime(_ dateMs: Int64, nowMs: Int64, timeZone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let date = Date(ms: dateMs)
        let sameDay = calendar.isDate(date, inSameDayAs: Date(ms: nowMs))
        return TimeFormat.string(date, sameDay ? "HH:mm" : "dd.MM. HH:mm", timeZone)
    }

    /// All timeline entries, `nowMs` first: the end of the 24 hours and
    /// midnight, from which on the times need the date.
    public static func timeline(_ data: EinsatzWidgetData, nowMs: Int64, timeZone: TimeZone = .current) -> [Int64] {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        var dates = [nowMs]
        if phase(data, nowMs: nowMs) == .running, let date = data.dateMs { dates.append(date + runningLimitMs) }
        if let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: Date(ms: nowMs))) {
            dates.append(midnight.ms)
        }
        return Set(dates).sorted()
    }

    public static func statusText(_ data: EinsatzWidgetData, nowMs: Int64) -> String {
        let exercise = data.art == "uebung"
        switch phase(data, nowMs: nowMs) {
        case .running: return exercise ? WidgetText.einsatzRunningUebung : WidgetText.einsatzRunning
        case .ended: return exercise ? WidgetText.einsatzLastUebung : WidgetText.einsatzLast
        }
    }
}

enum TimeFormat {
    static func formatter(_ pattern: String, _ timeZone: TimeZone) -> DateFormatter {
        let formatter = DateFormatter()
        // POSIX: neither the 12-hour setting nor the calendar of the device may change the result.
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = timeZone
        formatter.dateFormat = pattern
        formatter.isLenient = false
        return formatter
    }

    static func string(_ date: Date, _ pattern: String, _ timeZone: TimeZone) -> String {
        formatter(pattern, timeZone).string(from: date)
    }
}

/// Reads the times of a firecall document like `parseTimestamp`
/// (src/common/time-format.ts): ISO 8601 plus the German notations of older firecalls.
public enum FirecallTimeParser {
    /// With a zone — unambiguous.
    private static let zoned = [
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mmXXX",
    ]

    /// Without a zone — valid in the time zone of the device.
    private static let local = [
        "yyyy-MM-dd'T'HH:mm:ss.SSS",
        "yyyy-MM-dd'T'HH:mm:ss",
        "yyyy-MM-dd'T'HH:mm",
        "dd.MM.yyyy HH:mm:ss",
        "dd.MM.yyyy, HH:mm:ss",
        "dd.MM.yyyy'T'HH:mm:ss",
        "dd.MM.yyyy HH:mm",
    ]

    public static func parse(_ value: String?, localZone: TimeZone = .current) -> Int64? {
        guard let text = value.nonBlankTrimmed else { return nil }
        let utc = TimeZone(identifier: "UTC")!
        for pattern in zoned {
            if let date = TimeFormat.formatter(pattern, utc).date(from: text) { return date.ms }
        }
        for pattern in local {
            if let date = TimeFormat.formatter(pattern, localZone).date(from: text) { return date.ms }
        }
        return nil
    }
}

/// Last known state of the Einsatz widget. The widget renders only from here;
/// "Stand hh:mm" keeps anyone from taking an old state for current.
public final class EinsatzWidgetStore {
    private let defaults: UserDefaults
    private let stateKey = "einsatz_widget.state"
    private let databaseKey = "einsatz_widget.firestoreDb"

    public init(defaults: UserDefaults = AppGroup.defaults) {
        self.defaults = defaults
    }

    public func load() -> EinsatzWidgetData? {
        defaults.data(forKey: stateKey).flatMap { try? JSONDecoder().decode(EinsatzWidgetData.self, from: $0) }
    }

    public func save(_ data: EinsatzWidgetData) {
        defaults.set(try? JSONEncoder().encode(data), forKey: stateKey)
    }

    /// Firestore database (`NEXT_PUBLIC_FIRESTORE_DB`, empty = default). `nil`
    /// until the app has passed it once: then nobody knows whether to read
    /// from dev or prod, and nothing is read.
    public var firestoreDb: String? {
        get { defaults.string(forKey: databaseKey) }
        set { defaults.set(newValue, forKey: databaseKey) }
    }
}
