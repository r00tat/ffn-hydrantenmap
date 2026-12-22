import Foundation

/// Rough check of the Atemschutz sheets. The web app checks the domain rules;
/// here only what the device can tell immediately.
public enum AtemschutzActionInput {
    public static let widgetType = WidgetKind.atemschutz
    public static let druckMax = 400

    /// A time up to this far ahead counts for today, beyond that for yesterday.
    static let futureToleranceMs: Int64 = 5 * 60 * 1000

    public enum DruckResult: Equatable {
        case empty
        case value(Int)
        case invalid
    }

    /// Empty is allowed; otherwise a whole number from 0 to `druckMax` bar.
    public static func parseDruck(_ text: String?) -> DruckResult {
        guard let trimmed = text.nonBlankTrimmed else { return .empty }
        guard let value = Int(trimmed), (0...druckMax).contains(value) else { return .invalid }
        return .value(value)
    }

    /// Prefill of the time field, `HH:mm`.
    public static func formatTime(_ ms: Int64, zone: TimeZone = .current) -> String {
        TimeFormat.string(Date(ms: ms), "HH:mm", zone)
    }

    /// Unchanged against `prefill` the moment the sheet opened counts, with its
    /// seconds. Otherwise `hh:mm` of today, or of yesterday when that is more
    /// than `futureToleranceMs` ahead (past midnight). Unreadable → `nil`.
    public static func resolveTime(
        _ text: String?, prefill: String, openedAtMs: Int64, nowMs: Int64, zone: TimeZone = .current
    ) -> Int64? {
        let trimmed = text?.trimmed ?? ""
        if trimmed == prefill { return openedAtMs }
        guard let match = trimmed.wholeMatch(of: #/(\d{1,2})\s*[:.]?\s*(\d{2})/#),
              let hours = Int(match.1), let minutes = Int(match.2), hours <= 23, minutes <= 59
        else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        var components = calendar.dateComponents([.year, .month, .day], from: Date(ms: nowMs))
        components.hour = hours
        components.minute = minutes
        guard let today = calendar.date(from: components) else { return nil }
        if today.ms - nowMs > futureToleranceMs {
            return calendar.date(byAdding: .day, value: -1, to: today)?.ms
        }
        return today.ms
    }

    /// ISO 8601 in UTC, like `Date.toISOString()` of the web app.
    public static func toIsoUtc(_ ms: Int64) -> String {
        TimeFormat.string(Date(ms: ms), "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", TimeZone(identifier: "UTC")!)
    }

    /// Which fields a sheet shows.
    public struct Fields: Equatable {
        public var zeit = false
        public var druck = false
        public var amZiel = false
        public var rueckzug = false
        public var bemerkung = false
        public var auftrag = false
        public var einsatzziel = false
    }

    public static func fields(for action: TruppAction) -> Fields {
        switch action {
        case .abmarsch: return Fields(zeit: true, druck: true, auftrag: true, einsatzziel: true)
        case .druckabfrage: return Fields(zeit: true, druck: true, amZiel: true, rueckzug: true, bemerkung: true)
        case .rueckkehr: return Fields(zeit: true, druck: true)
        case .bereit: return Fields()
        }
    }

    /// `values` of the request (`WidgetActionValues` in src/common/widgetAction.ts):
    /// only visible, filled fields; check marks only when set.
    public static func values(
        _ action: TruppAction, zeitpunktMs: Int64?, druck: Int?, amZiel: Bool, rueckzug: Bool,
        bemerkung: String?, auftrag: String?, einsatzziel: String?
    ) -> [String: ActionValue] {
        let fields = fields(for: action)
        var values: [String: ActionValue] = [:]
        if fields.zeit, let zeitpunktMs { values["zeitpunkt"] = .string(toIsoUtc(zeitpunktMs)) }
        if fields.druck, let druck { values["druck"] = .int(druck) }
        if fields.amZiel, amZiel { values["amZiel"] = true }
        if fields.rueckzug, rueckzug { values["rueckzug"] = true }
        if fields.bemerkung, let text = bemerkung.nonBlankTrimmed { values["bemerkung"] = .string(text) }
        if fields.auftrag, let text = auftrag.nonBlankTrimmed { values["auftrag"] = .string(text) }
        if fields.einsatzziel, let text = einsatzziel.nonBlankTrimmed { values["einsatzziel"] = .string(text) }
        return values
    }

    /// "Wieder bereit" runs on one tap without a confirmation, so it only
    /// applies to a team the stored state still shows as returned.
    public static func bereitCommand(
        state: AtemschutzWidgetState?, firecallId: String, truppId: String
    ) -> WidgetCommand {
        guard let state, state.canWrite else { return .openPath(WidgetPath.ueberwachung) }
        guard state.firecallId == firecallId,
              state.trupps.contains(where: { $0.id == truppId && $0.status == .zurueck })
        else { return .targetGone }
        return .dispatch(WidgetActionRequest(
            type: widgetType, firecallId: firecallId, action: TruppAction.bereit.rawValue, targetId: truppId
        ))
    }
}

/// Suggestions for the sheet "Neuer Trupp" (`AtemschutzHints` in
/// src/common/atemschutzWidget.ts). Only from the open app, not by push.
public struct AtemschutzHints: Equatable {
    public var names: [String]
    public var feuerwehren: [String]
    public var einheiten: [String]
    public var einheit: String?

    public init(names: [String] = [], feuerwehren: [String] = [], einheiten: [String] = [], einheit: String? = nil) {
        self.names = names
        self.feuerwehren = feuerwehren
        self.einheiten = einheiten
        self.einheit = einheit
    }
}

/// Input of the sheet "Neuer Trupp".
public enum AtemschutzCreateInput {
    public static let action = "anlegen"

    /// Leader and two members.
    public static let nameFields = 3

    public static func parseHints(_ json: String?) -> AtemschutzHints {
        guard let fields = JSONFields(json: json) else { return AtemschutzHints() }
        return AtemschutzHints(
            names: fields.strings("names"),
            feuerwehren: fields.strings("feuerwehren"),
            einheiten: fields.strings("einheiten"),
            einheit: fields.string("einheit").nonBlankTrimmed
        )
    }

    /// The fire department of the firecall (the app sends it first).
    public static func defaultFeuerwehr(_ hints: AtemschutzHints) -> String? { hints.feuerwehren.first }

    public enum Result: Equatable {
        case ok([String: ActionValue])
        case missingFeuerwehr
        case missingNames
    }

    /// `values` of the request `anlegen`, checked like in the dialog (fire department and one name).
    public static func values(truppName: String?, feuerwehr: String?, names: [String?], einheit: String?) -> Result {
        guard let feuerwehr = feuerwehr.nonBlankTrimmed else { return .missingFeuerwehr }
        let mitglieder = names.compactMap(\.nonBlankTrimmed)
        guard !mitglieder.isEmpty else { return .missingNames }
        var values: [String: ActionValue] = ["feuerwehr": .string(feuerwehr), "mitglieder": .strings(mitglieder)]
        if let truppName = truppName.nonBlankTrimmed { values["truppName"] = .string(truppName) }
        if let einheit = einheit.nonBlankTrimmed { values["entsendetAn"] = .string(einheit) }
        return .ok(values)
    }

    /// Suggestions below a field: a word starts with the text, as in Android's
    /// `ArrayAdapter`. Nothing once the text is one of the values.
    public static func suggestions(_ values: [String], for text: String, minLength: Int = 2, limit: Int = 5) -> [String] {
        let query = text.trimmed.lowercased()
        guard query.count >= minLength, !values.contains(where: { $0.lowercased() == query }) else { return [] }
        let matches = values.filter { value in
            let lower = value.lowercased()
            return lower.hasPrefix(query) || lower.split(separator: " ").contains { $0.hasPrefix(query) }
        }
        return Array(matches.prefix(limit))
    }
}
