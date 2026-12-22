import Foundation

/// State of the Atemschutz widget as built by `buildAtemschutzWidgetState`
/// (src/common/atemschutzWidget.ts). The field names are the contract with the
/// TypeScript side; times in milliseconds since 1970.
public struct AtemschutzWidgetState: Equatable {
    public var firecallId: String
    public var firecallName: String
    public var generatedAt: Int64
    public var canWrite: Bool
    public var more: Int
    public var trupps: [AtemschutzWidgetTrupp]

    public init(
        firecallId: String, firecallName: String, generatedAt: Int64, canWrite: Bool, more: Int,
        trupps: [AtemschutzWidgetTrupp]
    ) {
        self.firecallId = firecallId
        self.firecallName = firecallName
        self.generatedAt = generatedAt
        self.canWrite = canWrite
        self.more = more
        self.trupps = trupps
    }
}

public struct AtemschutzWidgetTrupp: Equatable, Identifiable {
    public var id: String
    public var name: String
    public var status: TruppStatus
    public var abmarschAt: Int64?
    /// Calculated retreat, target of the countdown.
    public var rueckzugAt: Int64?
    /// Retreat already started; then there are no times for the color.
    public var rueckzugSeit: Int64?
    public var achtungAt: Int64?
    public var kritischAt: Int64?
    /// As of `generatedAt`.
    public var dringlichkeit: WidgetColor?
    /// Last measurement; while deployed the basis of the estimate.
    public var druck: Int?
    public var druckAt: Int64?
    /// Estimated pressure as of `generatedAt` (pauses already deducted), only while deployed.
    public var vermutet: Int?
    /// Relevant consumption in bar/min; missing during a pause.
    public var barProMin: Double?
    public var ziel: String?
    /// Consumption in percent (0–100) as of `generatedAt`.
    public var fortschritt: Int?

    public init(
        id: String, name: String, status: TruppStatus, abmarschAt: Int64? = nil, rueckzugAt: Int64? = nil,
        rueckzugSeit: Int64? = nil, achtungAt: Int64? = nil, kritischAt: Int64? = nil,
        dringlichkeit: WidgetColor? = nil, druck: Int? = nil, druckAt: Int64? = nil, vermutet: Int? = nil,
        barProMin: Double? = nil, ziel: String? = nil, fortschritt: Int? = nil
    ) {
        self.id = id
        self.name = name
        self.status = status
        self.abmarschAt = abmarschAt
        self.rueckzugAt = rueckzugAt
        self.rueckzugSeit = rueckzugSeit
        self.achtungAt = achtungAt
        self.kritischAt = kritischAt
        self.dringlichkeit = dringlichkeit
        self.druck = druck
        self.druckAt = druckAt
        self.vermutet = vermutet
        self.barProMin = barProMin
        self.ziel = ziel
        self.fortschritt = fortschritt
    }
}

/// `TruppStatus` in src/common/atemschutz.ts without `abgemeldet`.
public enum TruppStatus: String, CaseIterable {
    case bereit, zugeteilt, imEinsatz, zurueck
}

/// Color of the dot; the first four correspond to `Dringlichkeit` of the TypeScript side.
public enum WidgetColor: Int, CaseIterable {
    case ok, achtung, kritisch, ueberschritten, neutral

    static func fromWire(_ value: String?) -> WidgetColor? {
        switch value {
        case "ok": return .ok
        case "achtung": return .achtung
        case "kritisch": return .kritisch
        case "ueberschritten": return .ueberschritten
        default: return nil
        }
    }
}

/// Buttons per team; the raw value is `action` of the request (src/common/widgetAction.ts).
public enum TruppAction: String, CaseIterable {
    case abmarsch, druckabfrage, rueckkehr, bereit
}

public enum AtemschutzWidgetModel {
    /// From here on the state counts as old and "Stand hh:mm" turns orange.
    public static let staleMs: Int64 = 15 * 60 * 1000

    /// Interval of the timeline entries that carry on the estimated pressure.
    /// Android redraws every minute; WidgetKit renders all entries in advance
    /// and recommends keeping them further apart. Two minutes are about 15 bar.
    public static let estimateRefreshMs: Int64 = 2 * 60 * 1000

    /// Broken JSON → `nil`; rows with an unknown status are dropped.
    public static func parse(_ json: String?) -> AtemschutzWidgetState? {
        guard let fields = JSONFields(json: json), let firecallId = fields.nonBlank("firecallId") else { return nil }
        return AtemschutzWidgetState(
            firecallId: firecallId,
            firecallName: fields.text("firecallName"),
            generatedAt: fields.int64("generatedAt") ?? 0,
            canWrite: fields.bool("canWrite"),
            more: max(fields.int("more") ?? 0, 0),
            trupps: fields.objects("trupps").compactMap(parseTrupp)
        )
    }

    private static func parseTrupp(_ row: JSONFields) -> AtemschutzWidgetTrupp? {
        guard let id = row.nonBlank("id"), let status = TruppStatus(rawValue: row.text("status")) else { return nil }
        return AtemschutzWidgetTrupp(
            id: id,
            name: row.text("name"),
            status: status,
            abmarschAt: row.int64("abmarschAt"),
            rueckzugAt: row.int64("rueckzugAt"),
            rueckzugSeit: row.int64("rueckzugSeit"),
            achtungAt: row.int64("achtungAt"),
            kritischAt: row.int64("kritischAt"),
            dringlichkeit: WidgetColor.fromWire(row.string("dringlichkeit")),
            druck: row.int("druck"),
            druckAt: row.int64("druckAt"),
            vermutet: row.int("vermutet"),
            barProMin: row.double("barProMin").flatMap { $0 > 0 ? $0 : nil },
            ziel: row.nonBlank("ziel"),
            fortschritt: row.int("fortschritt").map { min(max($0, 0), 100) }
        )
    }

    /// The thresholds arrive calculated so that the widget can recolor without
    /// a network. After the retreat has started the delivered urgency counts
    /// (reserve pressure), like `dringlichkeit()` of the TypeScript side.
    public static func color(of trupp: AtemschutzWidgetTrupp, at nowMs: Int64) -> WidgetColor {
        guard trupp.status == .imEinsatz else { return .neutral }
        guard trupp.rueckzugSeit == nil, let rueckzugAt = trupp.rueckzugAt else {
            return trupp.dringlichkeit ?? .neutral
        }
        if nowMs >= rueckzugAt { return .ueberschritten }
        if let kritischAt = trupp.kritischAt, nowMs >= kritischAt { return .kritisch }
        if let achtungAt = trupp.achtungAt, nowMs >= achtungAt { return .achtung }
        return .ok
    }

    private static func futureColorChanges(_ state: AtemschutzWidgetState, _ nowMs: Int64) -> [Int64] {
        state.trupps
            .filter { $0.status == .imEinsatz && $0.rueckzugSeit == nil }
            .flatMap { [$0.achtungAt, $0.kritischAt, $0.rueckzugAt] }
            .compactMap { $0 }
            .filter { $0 > nowMs }
    }

    /// Next color change over all teams.
    public static func nextColorChange(_ state: AtemschutzWidgetState, nowMs: Int64) -> Int64? {
        futureColorChanges(state, nowMs).min()
    }

    /// `vermutet` (value of the card at `generatedAt`, pauses deducted) carried
    /// on with the relevant consumption, like `vermuteterDruck` in
    /// `berechneStand`. Without a consumption (pause) it stands still.
    public static func estimatedDruck(_ trupp: AtemschutzWidgetTrupp, generatedAt: Int64, nowMs: Int64) -> Int? {
        guard trupp.status == .imEinsatz, let vermutet = trupp.vermutet else { return nil }
        guard let barProMin = trupp.barProMin else { return max(vermutet, 0) }
        let minutes = Double(max(nowMs - generatedAt, 0)) / 60_000
        let value = (Double(vermutet) - barProMin * minutes + 0.5).rounded(.down)
        return Int(max(value, 0))
    }

    private static func estimates(_ state: AtemschutzWidgetState, _ nowMs: Int64) -> Bool {
        state.trupps.contains {
            $0.barProMin != nil && (estimatedDruck($0, generatedAt: state.generatedAt, nowMs: nowMs) ?? 0) > 0
        }
    }

    /// When to draw again: color change, "Stand" turns orange or, while a
    /// pressure is being estimated, after `estimateRefreshMs`.
    public static func nextRender(_ state: AtemschutzWidgetState, nowMs: Int64) -> Int64? {
        var candidates = futureColorChanges(state, nowMs)
        let staleAt = state.generatedAt + staleMs
        if state.generatedAt > 0, staleAt > nowMs { candidates.append(staleAt) }
        if estimates(state, nowMs) { candidates.append(nowMs + estimateRefreshMs) }
        return candidates.min()
    }

    /// How far ahead the estimate is prepared. Longer than any cylinder lasts
    /// at usual consumption; it bounds the entries at an unusually low one.
    static let estimateHorizonMs: Int64 = 2 * 60 * 60 * 1000

    /// All timeline entries, `nowMs` first. Beyond the horizon only color
    /// changes and the stale limit remain, so none of them is ever lost.
    public static func timeline(_ state: AtemschutzWidgetState, nowMs: Int64) -> [Int64] {
        var dates = [nowMs]
        var current = nowMs
        while let next = nextRender(state, nowMs: current), next <= nowMs + estimateHorizonMs {
            dates.append(next)
            current = next
        }
        let staleAt = state.generatedAt + staleMs
        let fixed = futureColorChanges(state, current) + (state.generatedAt > 0 && staleAt > current ? [staleAt] : [])
        return dates + Set(fixed).sorted()
    }

    public static func isStale(_ state: AtemschutzWidgetState, nowMs: Int64) -> Bool {
        nowMs - state.generatedAt >= staleMs
    }

    public static func actions(for trupp: AtemschutzWidgetTrupp, canWrite: Bool) -> [TruppAction] {
        guard canWrite else { return [] }
        switch trupp.status {
        case .bereit, .zugeteilt: return [.abmarsch]
        case .imEinsatz: return [.druckabfrage, .rueckkehr]
        case .zurueck: return [.bereit]
        }
    }

    /// Discards what belongs to another firecall than the one the app reported
    /// last and what is older than the stored state of the same firecall: push
    /// messages do not keep their order.
    public static func acceptsPush(
        reportedFirecallId: String?, current: AtemschutzWidgetState?, incoming: AtemschutzWidgetState
    ) -> Bool {
        let expected = reportedFirecallId.nonBlankTrimmed ?? current?.firecallId
        if let expected, expected != incoming.firecallId { return false }
        if let current, current.firecallId == incoming.firecallId, incoming.generatedAt < current.generatedAt {
            return false
        }
        return true
    }

    /// `revoked` clears only the state of the affected firecall.
    public static func revokes(
        reportedFirecallId: String?, current: AtemschutzWidgetState?, firecallId: String
    ) -> Bool {
        let stored = current?.firecallId ?? reportedFirecallId.nonBlankTrimmed
        return stored == nil || firecallId.isBlank || stored == firecallId
    }

    /// Teams that fit, most urgent first, and how many are missing. The list
    /// arrives sorted as of `generatedAt`; the deployed teams are ranked again
    /// because a widget that cannot scroll must not hide one that turned red.
    ///
    /// - Parameters:
    ///   - capacity: teams that fit without the row "+n weitere".
    ///   - capacityWithMore: teams that fit above that row. It is lower than a
    ///     team, so there can be room for it without giving one up.
    public static func visible(
        _ state: AtemschutzWidgetState, nowMs: Int64, capacity: Int, capacityWithMore: Int
    ) -> (trupps: [AtemschutzWidgetTrupp], hidden: Int) {
        func rank(_ trupp: AtemschutzWidgetTrupp) -> Int {
            guard trupp.status == .imEinsatz else { return -1 }
            let color = color(of: trupp, at: nowMs)
            return color == .neutral ? 0 : color.rawValue
        }
        let sorted = state.trupps.enumerated()
            .sorted { (rank($1.element), $0.offset) < (rank($0.element), $1.offset) }
            .map(\.element)
        if sorted.count <= (state.more > 0 ? capacityWithMore : capacity) { return (sorted, state.more) }
        let shown = Array(sorted.prefix(max(capacityWithMore, 0)))
        return (shown, sorted.count - shown.count + state.more)
    }

    /// "≈ 182 bar (210 bar um 10:38) · OG 2" while deployed, otherwise
    /// "210 bar (10:38) · OG 2". The estimate comes first because it decides;
    /// the measurement behind it shows what it is based on.
    public static func detail(
        _ trupp: AtemschutzWidgetTrupp, generatedAt: Int64, nowMs: Int64, timeZone: TimeZone = .current
    ) -> String {
        var parts: [String] = []
        if let druck = trupp.druck {
            if let druckAt = trupp.druckAt {
                let time = WidgetText.time(druckAt, timeZone)
                if let estimated = estimatedDruck(trupp, generatedAt: generatedAt, nowMs: nowMs) {
                    parts.append("≈ \(estimated) bar (\(druck) bar um \(time))")
                } else {
                    parts.append("\(druck) bar (\(time))")
                }
            } else {
                parts.append("\(druck) bar")
            }
        }
        if let ziel = trupp.ziel { parts.append(ziel) }
        return parts.joined(separator: WidgetText.separator)
    }
}

/// Storage of the Atemschutz widget: the last state, the firecall the app
/// reported last (messages of another one are discarded) and the suggestions
/// for "Neuer Trupp", which only the open app delivers.
public final class AtemschutzWidgetStore {
    private let defaults: UserDefaults
    private let stateKey = "atemschutz_widget.state"
    private let firecallKey = "atemschutz_widget.firecallId"
    private let hintsKey = "atemschutz_widget.hints"

    public init(defaults: UserDefaults = AppGroup.defaults) {
        self.defaults = defaults
    }

    public func load() -> AtemschutzWidgetState? {
        AtemschutzWidgetModel.parse(defaults.string(forKey: stateKey))
    }

    /// State from the open app: always valid and determines the firecall.
    public func save(_ stateJson: String) -> Bool {
        StoreLock.sync {
            guard let state = AtemschutzWidgetModel.parse(stateJson) else { return false }
            defaults.set(stateJson, forKey: stateKey)
            defaults.set(state.firecallId, forKey: firecallKey)
            return true
        }
    }

    public func applyPush(firecallId: String, payload: String, revoked: Bool) {
        StoreLock.sync {
            let reported = defaults.string(forKey: firecallKey)
            let current = load()
            if revoked {
                if AtemschutzWidgetModel.revokes(reportedFirecallId: reported, current: current, firecallId: firecallId) {
                    defaults.removeObject(forKey: stateKey)
                    defaults.removeObject(forKey: firecallKey)
                }
                return
            }
            guard let incoming = AtemschutzWidgetModel.parse(payload),
                  // Envelope and payload must name the same firecall.
                  firecallId.isBlank || incoming.firecallId == firecallId,
                  AtemschutzWidgetModel.acceptsPush(reportedFirecallId: reported, current: current, incoming: incoming)
            else { return }
            defaults.set(payload, forKey: stateKey)
            if reported.nonBlankTrimmed == nil { defaults.set(incoming.firecallId, forKey: firecallKey) }
        }
    }

    public func saveHints(_ json: String) -> Bool {
        guard !json.isBlank else { return false }
        defaults.set(json, forKey: hintsKey)
        return true
    }

    public func loadHints() -> AtemschutzHints {
        AtemschutzCreateInput.parseHints(defaults.string(forKey: hintsKey))
    }

    /// No Atemschutz widget left: nobody needs the state.
    public func clear() {
        StoreLock.sync {
            [stateKey, firecallKey, hintsKey].forEach(defaults.removeObject(forKey:))
        }
    }
}
