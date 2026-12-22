import Foundation

/// Tolerant reading of the JSON states. "Missing" stays distinct from 0 and
/// unreadable values count as missing.
struct JSONFields {
    let object: [String: Any]

    init(_ object: [String: Any]) {
        self.object = object
    }

    init?(json: String?) {
        guard let json, !json.isBlank, let data = json.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return nil }
        self.object = object
    }

    func has(_ key: String) -> Bool { object[key] != nil }

    func string(_ key: String) -> String? {
        switch object[key] {
        case let value as String: return value
        case let value as NSNumber: return value.stringValue
        default: return nil
        }
    }

    func text(_ key: String) -> String { string(key) ?? "" }

    func nonBlank(_ key: String) -> String? {
        string(key).flatMap { $0.isBlank ? nil : $0 }
    }

    func double(_ key: String) -> Double? {
        let value: Double?
        switch object[key] {
        case let number as NSNumber: value = number.doubleValue
        case let text as String: value = Double(text)
        default: value = nil
        }
        return value.flatMap { $0.isFinite ? $0 : nil }
    }

    func int64(_ key: String) -> Int64? {
        // `Int64(_: Double)` traps outside the range.
        double(key).flatMap { Int64(exactly: $0.rounded(.towardZero)) }
    }

    func int(_ key: String) -> Int? { int64(key).map(Int.init) }

    func bool(_ key: String) -> Bool {
        switch object[key] {
        case let value as Bool: return value
        case let value as String: return value.lowercased() == "true"
        default: return false
        }
    }

    func objects(_ key: String) -> [JSONFields] {
        (object[key] as? [Any] ?? []).compactMap { ($0 as? [String: Any]).map(JSONFields.init) }
    }

    /// Trimmed, non-empty strings of an array.
    func strings(_ key: String) -> [String] {
        (object[key] as? [Any] ?? []).compactMap { ($0 as? String)?.trimmed }.filter { !$0.isEmpty }
    }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var isBlank: Bool { trimmed.isEmpty }
}

extension Optional where Wrapped == String {
    /// Trimmed text or `nil` when there is nothing in it.
    var nonBlankTrimmed: String? {
        guard let text = self?.trimmed, !text.isEmpty else { return nil }
        return text
    }
}

extension Date {
    /// Milliseconds since 1970, the time unit of the contract with the web app.
    public var ms: Int64 { Int64((timeIntervalSince1970 * 1000).rounded(.down)) }

    public init(ms: Int64) {
        self.init(timeIntervalSince1970: Double(ms) / 1000)
    }
}
