import Foundation

/// State of the Zusagen widget as built by `buildZusagenWidgetState`
/// (src/common/zusagenWidget.ts). The field names are the contract with the
/// TypeScript side; times in milliseconds since 1970. An empty `firecallId`
/// means "Kein laufender Alarm".
public struct ZusagenWidgetState: Equatable {
    public var firecallId: String
    public var firecallName: String
    public var alarmAt: Int64
    public var generatedAt: Int64
    public var canWrite: Bool
    /// Missing = no assignment rules, "Vorschlag" disabled.
    public var proposeLabel: ProposeLabel?
    public var vehicles: [ZusagenVehicle]
    public var persons: [ZusagenPerson]
    public var functions: [ZusagenFunction]
    /// Commitments missing because of the message size (all without a vehicle).
    public var more: Int

    public init(
        firecallId: String, firecallName: String, alarmAt: Int64, generatedAt: Int64, canWrite: Bool,
        proposeLabel: ProposeLabel?, vehicles: [ZusagenVehicle], persons: [ZusagenPerson],
        functions: [ZusagenFunction], more: Int
    ) {
        self.firecallId = firecallId
        self.firecallName = firecallName
        self.alarmAt = alarmAt
        self.generatedAt = generatedAt
        self.canWrite = canWrite
        self.proposeLabel = proposeLabel
        self.vehicles = vehicles
        self.persons = persons
        self.functions = functions
        self.more = more
    }

    public var hasAlarm: Bool { !firecallId.isBlank }
}

public struct ZusagenVehicle: Equatable, Identifiable {
    public let id: String
    public let name: String
    /// Already formatted, e.g. "7/9 GK MA ATS×2".
    public let summary: String
    /// Short names of missing required positions, e.g. "GK".
    public let missing: String?

    public init(id: String, name: String, summary: String, missing: String? = nil) {
        self.id = id
        self.name = name
        self.summary = summary
        self.missing = missing
    }
}

public struct ZusagenPerson: Equatable, Identifiable {
    public let id: String
    public let name: String
    /// Index in `ZusagenWidgetState.vehicles`; `nil` = not assigned.
    public let vehicle: Int?
    /// Short name of the function on the vehicle.
    public let function: String?
    /// Short names of the qualifications, e.g. "ATS MA".
    public let qualifications: String?

    public init(id: String, name: String, vehicle: Int? = nil, function: String? = nil, qualifications: String? = nil) {
        self.id = id
        self.name = name
        self.vehicle = vehicle
        self.function = function
        self.qualifications = qualifications
    }
}

public struct ZusagenFunction: Equatable, Identifiable {
    public let id: String
    public let short: String

    public init(id: String, short: String) {
        self.id = id
        self.short = short
    }
}

/// Label of the suggestion button by `proposeCrew(...).mode`.
public enum ProposeLabel: String {
    case vorschlag, auffuellen
}

/// "12 Zusagen · 4 ATS · 9/14 eingeteilt".
public struct ZusagenCounts: Equatable {
    public let zusagen: Int
    public let ats: Int
    public let assigned: Int
}

/// One row of the list, in the order of the widget.
public enum ZusagenRow: Equatable {
    case vehicle(index: Int, vehicle: ZusagenVehicle, crew: [ZusagenPerson])
    /// "Noch nicht eingeteilt", count including `ZusagenWidgetState.more`.
    case unassignedHeader(count: Int)
    case person(ZusagenPerson)
    case more(count: Int)
}

public enum ZusagenWidgetModel {
    /// While the chain on the server runs (20 min after the alarm) a state arrives every 10–30 s.
    public static let chainMs: Int64 = 20 * 60 * 1000

    /// During the chain a state is old after 2 min …
    public static let staleChainMs: Int64 = 2 * 60 * 1000

    /// … afterwards only after 15 min, as in the Atemschutz widget.
    public static let staleMs: Int64 = 15 * 60 * 1000

    /// Until then the time since the alarm counts; afterwards the widget shows date and time.
    public static let elapsedMaxMs: Int64 = 24 * 60 * 60 * 1000

    /// Rows without an `id` are dropped. A vehicle index outside the list
    /// counts as "not assigned", so the person does not disappear.
    public static func parse(_ json: String?) -> ZusagenWidgetState? {
        guard let fields = JSONFields(json: json), fields.has("firecallId") else { return nil }
        let vehicles = fields.objects("vehicles").compactMap { row in
            row.nonBlank("id").map {
                ZusagenVehicle(id: $0, name: row.text("name"), summary: row.text("summary"), missing: row.nonBlank("missing"))
            }
        }
        let persons = fields.objects("persons").compactMap { row in
            row.nonBlank("id").map {
                ZusagenPerson(
                    id: $0,
                    name: row.text("name"),
                    vehicle: row.int("v").flatMap { vehicles.indices.contains($0) ? $0 : nil },
                    function: row.nonBlank("f"),
                    qualifications: row.nonBlank("q")
                )
            }
        }
        let functions = fields.objects("functions").compactMap { row in
            row.nonBlank("id").map { ZusagenFunction(id: $0, short: row.nonBlank("short") ?? $0) }
        }
        return ZusagenWidgetState(
            firecallId: fields.text("firecallId").trimmed,
            firecallName: fields.text("firecallName"),
            alarmAt: fields.int64("alarmAt") ?? 0,
            generatedAt: fields.int64("generatedAt") ?? 0,
            canWrite: fields.bool("canWrite"),
            proposeLabel: fields.string("proposeLabel").flatMap(ProposeLabel.init(rawValue:)),
            vehicles: vehicles,
            persons: persons,
            functions: functions,
            more: max(fields.int("more") ?? 0, 0)
        )
    }

    /// Whether the qualifications contain "ATS" as its own short name (not "ATSL").
    public static func isAts(_ person: ZusagenPerson) -> Bool {
        (person.qualifications ?? "")
            .split { $0.isWhitespace || ",;/·|+".contains($0) }
            .contains { $0.uppercased() == "ATS" }
    }

    /// The omitted commitments are all without a vehicle; they count as
    /// commitments, but not as ATS (unknown).
    public static func counts(_ state: ZusagenWidgetState) -> ZusagenCounts {
        ZusagenCounts(
            zusagen: state.persons.count + state.more,
            ats: state.persons.filter(isAts).count,
            assigned: state.persons.filter { $0.vehicle != nil }.count
        )
    }

    public static func crew(_ state: ZusagenWidgetState, vehicle index: Int) -> [ZusagenPerson] {
        state.persons.filter { $0.vehicle == index }
    }

    public static func unassigned(_ state: ZusagenWidgetState) -> [ZusagenPerson] {
        state.persons.filter { $0.vehicle == nil }
    }

    /// Vehicles in the delivered order, then everybody without a vehicle.
    public static func rows(_ state: ZusagenWidgetState) -> [ZusagenRow] {
        guard state.hasAlarm else { return [] }
        var rows = state.vehicles.enumerated().map { index, vehicle in
            ZusagenRow.vehicle(index: index, vehicle: vehicle, crew: crew(state, vehicle: index))
        }
        let unassigned = unassigned(state)
        if !unassigned.isEmpty || state.more > 0 {
            rows.append(.unassignedHeader(count: unassigned.count + state.more))
            rows += unassigned.map(ZusagenRow.person)
            if state.more > 0 { rows.append(.more(count: state.more)) }
        }
        return rows
    }

    /// Does the clock since the alarm run? Older firecalls stay, only without it.
    public static func countsElapsed(_ state: ZusagenWidgetState, nowMs: Int64) -> Bool {
        state.hasAlarm && state.alarmAt > 0 && nowMs - state.alarmAt <= elapsedMaxMs
    }

    public static func isStale(_ state: ZusagenWidgetState, nowMs: Int64) -> Bool {
        guard state.generatedAt > 0 else { return false }
        let chainActive = state.alarmAt > 0 && nowMs < state.alarmAt + chainMs
        return nowMs - state.generatedAt >= (chainActive ? staleChainMs : staleMs)
    }

    /// Next time `isStale` can change: end of the 2 min, end of the chain (the
    /// limit jumps to 15 min) or end of the 15 min.
    public static func nextRender(_ state: ZusagenWidgetState, nowMs: Int64) -> Int64? {
        guard state.generatedAt > 0 else { return nil }
        var candidates = [state.generatedAt + staleMs]
        if state.alarmAt > 0 {
            let chainEnd = state.alarmAt + chainMs
            candidates.append(chainEnd)
            let chainStale = state.generatedAt + staleChainMs
            if chainStale < chainEnd { candidates.append(chainStale) }
        }
        return candidates.filter { $0 > nowMs }.min()
    }

    /// All timeline entries, `nowMs` first: the stale limits and the moment
    /// the clock is replaced by date and time.
    public static func timeline(_ state: ZusagenWidgetState, nowMs: Int64) -> [Int64] {
        var dates = [nowMs]
        while let next = nextRender(state, nowMs: dates[dates.count - 1]) { dates.append(next) }
        if countsElapsed(state, nowMs: nowMs) { dates.append(state.alarmAt + elapsedMaxMs + 1) }
        return Set(dates).sorted()
    }

    /// The widget follows the latest alarm of the groups, not a firecall chosen
    /// in the app:
    /// - same firecall or "no alarm": older than the state → discarded (push
    ///   messages do not keep their order);
    /// - another firecall: only if its alarm is not older, so a chain still
    ///   running for an earlier alarm does not displace the new one.
    public static func acceptsPush(current: ZusagenWidgetState?, incoming: ZusagenWidgetState) -> Bool {
        guard let current, current.hasAlarm || !incoming.hasAlarm else { return true }
        if !incoming.hasAlarm || current.firecallId == incoming.firecallId {
            return incoming.generatedAt >= current.generatedAt
        }
        return incoming.alarmAt >= current.alarmAt
    }

    /// `revoked` clears the state if it belongs to the named firecall (or none is named).
    public static func revokes(current: ZusagenWidgetState?, firecallId: String) -> Bool {
        guard let current, current.hasAlarm else { return true }
        return firecallId.isBlank || current.firecallId == firecallId
    }

    /// Function preselected in the sheet: by the short name on the person.
    public static func currentFunction(_ state: ZusagenWidgetState, _ person: ZusagenPerson) -> ZusagenFunction? {
        guard let short = person.function else { return nil }
        return state.functions.first { $0.short == short } ?? state.functions.first { $0.id == short }
    }
}

/// What fits into a widget that cannot scroll.
public enum ZusagenLayout {
    public struct Heights {
        public var vehicle: (Int) -> Double
        public var person: Double
        public var label: Double

        /// - Parameter vehicle: height of the card by vehicle index (the crew wraps).
        public init(person: Double, label: Double, vehicle: @escaping (Int) -> Double) {
            self.vehicle = vehicle
            self.person = person
            self.label = label
        }
    }

    public struct Vehicles: Equatable {
        /// Indices in the dispatch order.
        public let shown: [Int]
        public let hidden: Int
    }

    public struct Persons: Equatable {
        public let shown: [ZusagenPerson]
        /// Including `ZusagenWidgetState.more`.
        public let hidden: Int
    }

    /// When not all fit, vehicles with a missing position come first.
    public static func vehicles(_ state: ZusagenWidgetState, height: Double, heights: Heights) -> Vehicles {
        let all = Array(state.vehicles.indices)
        if all.reduce(0, { $0 + heights.vehicle($1) }) <= height { return Vehicles(shown: all, hidden: 0) }
        let byUrgency = all.filter { state.vehicles[$0].missing != nil } + all.filter { state.vehicles[$0].missing == nil }
        var left = height - heights.label
        let shown = byUrgency.prefix { index in
            left -= heights.vehicle(index)
            return left >= 0
        }
        return Vehicles(shown: shown.sorted(), hidden: all.count - shown.count)
    }

    /// - Parameter height: without the heading "Noch nicht eingeteilt".
    public static func persons(_ state: ZusagenWidgetState, height: Double, heights: Heights) -> Persons {
        let all = ZusagenWidgetModel.unassigned(state)
        let moreLabel = state.more > 0 ? heights.label : 0
        if Double(all.count) * heights.person + moreLabel <= height { return Persons(shown: all, hidden: state.more) }
        let fitting = max(Int((height - heights.label) / heights.person), 0)
        let shown = Array(all.prefix(fitting))
        return Persons(shown: shown, hidden: all.count - shown.count + state.more)
    }

    /// Both below each other. Some room is kept for the people without a
    /// vehicle — they are what still has to be done — but at least one vehicle
    /// is shown as long as it fits.
    public static func column(
        _ state: ZusagenWidgetState, height: Double, heights: Heights
    ) -> (vehicles: Vehicles, persons: Persons) {
        let unassigned = ZusagenWidgetModel.unassigned(state).count
        guard unassigned + state.more > 0 else {
            return (vehicles(state, height: height, heights: heights), Persons(shown: [], hidden: 0))
        }
        var best = vehicles(state, height: height - heights.label, heights: heights)
        for reserved in stride(from: min(unassigned, 2), to: 0, by: -1) {
            let reserve = heights.label * 2 + Double(reserved) * heights.person
            let candidate = vehicles(state, height: height - reserve, heights: heights)
            if !candidate.shown.isEmpty || state.vehicles.isEmpty {
                best = candidate
                break
            }
        }
        let used = best.shown.reduce(0) { $0 + heights.vehicle($1) } + (best.hidden > 0 ? heights.label : 0)
        return (best, persons(state, height: height - used - heights.label, heights: heights))
    }
}

/// Storage of the Zusagen widget. Unlike the Atemschutz widget the app does not
/// determine a firecall (`ZusagenWidgetModel.acceptsPush`).
public final class ZusagenWidgetStore {
    private let defaults: UserDefaults
    private let stateKey = "zusagen_widget.state"

    public init(defaults: UserDefaults = AppGroup.defaults) {
        self.defaults = defaults
    }

    public func load() -> ZusagenWidgetState? {
        ZusagenWidgetModel.parse(defaults.string(forKey: stateKey))
    }

    /// State from the open app: always valid.
    public func save(_ stateJson: String) -> Bool {
        StoreLock.sync {
            guard ZusagenWidgetModel.parse(stateJson) != nil else { return false }
            defaults.set(stateJson, forKey: stateKey)
            return true
        }
    }

    public func applyPush(firecallId: String, payload: String, revoked: Bool) {
        StoreLock.sync {
            let current = load()
            if revoked {
                if ZusagenWidgetModel.revokes(current: current, firecallId: firecallId) { clear() }
                return
            }
            guard let incoming = ZusagenWidgetModel.parse(payload),
                  // Envelope and payload must name the same firecall.
                  firecallId.isBlank || incoming.firecallId == firecallId,
                  ZusagenWidgetModel.acceptsPush(current: current, incoming: incoming)
            else { return }
            defaults.set(payload, forKey: stateKey)
        }
    }

    public func clear() {
        defaults.removeObject(forKey: stateKey)
    }
}
