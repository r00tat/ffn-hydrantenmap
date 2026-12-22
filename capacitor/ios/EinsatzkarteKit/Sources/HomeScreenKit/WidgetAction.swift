import Foundation

/// A value of `WidgetActionValues` (src/common/widgetAction.ts).
public enum ActionValue: Equatable, ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral,
    ExpressibleByArrayLiteral {
    case string(String)
    case int(Int)
    case bool(Bool)
    case strings([String])

    public init(stringLiteral value: String) { self = .string(value) }
    public init(integerLiteral value: Int) { self = .int(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(arrayLiteral elements: String...) { self = .strings(elements) }

    public var jsonValue: Any {
        switch self {
        case let .string(value): return value
        case let .int(value): return value
        case let .bool(value): return value
        case let .strings(value): return value
        }
    }
}

/// Request of a widget to the web app (`WidgetActionRequest` in src/common/widgetAction.ts).
public struct WidgetActionRequest: Equatable {
    public let id: String
    public let type: String
    public let firecallId: String
    public let action: String
    /// Empty for requests without a target (`propose`, `refresh`, `anlegen`).
    public let targetId: String
    public let values: [String: ActionValue]

    public init(
        id: String = UUID().uuidString.lowercased(), type: String, firecallId: String, action: String,
        targetId: String = "", values: [String: ActionValue] = [:]
    ) {
        self.id = id
        self.type = type
        self.firecallId = firecallId
        self.action = action
        self.targetId = targetId
        self.values = values
    }

    public var jsonObject: [String: Any] {
        [
            "id": id, "type": type, "firecallId": firecallId, "action": action, "targetId": targetId,
            "values": values.mapValues(\.jsonValue),
        ]
    }

    /// Page of the widget, loaded when the request is handed over as a start
    /// action. Otherwise the web view would show whatever page was open last.
    public var fallbackPath: String? { Self.path(forType: type) }

    public static func path(forType type: String) -> String? {
        switch type {
        case WidgetKind.zusagen: return WidgetPath.einteilung
        case WidgetKind.atemschutz: return WidgetPath.ueberwachung
        default: return nil
        }
    }
}

/// What a button without input results in, after checking the stored state.
public enum WidgetCommand: Equatable {
    case dispatch(WidgetActionRequest)
    case openPath(String)
    /// The target is no longer in the state (a new state arrived in between).
    case targetGone
    case ignored
}

/// Bridge between the widget sheets and the web app (docs/startbildschirm.md,
/// "Aufträge vom Widget"). Without an answer within `timeoutMs` the caller
/// hands the request over as a start action (`onFallback`).
public final class WidgetActionBus {
    public typealias Scheduler = (_ delayMs: Int64, _ block: @escaping () -> Void) -> Void

    public struct Callbacks {
        let onResult: (Bool, String?) -> Void
        let onFallback: () -> Void

        public init(onResult: @escaping (Bool, String?) -> Void, onFallback: @escaping () -> Void) {
            self.onResult = onResult
            self.onFallback = onFallback
        }
    }

    public static let timeoutMs: Int64 = 4_000

    private let schedule: Scheduler
    private let lock = NSLock()
    private var pending: [String: Callbacks] = [:]

    public init(schedule: @escaping Scheduler) {
        self.schedule = schedule
    }

    /// - Parameter deliver: passes the request to the web app; `false` = nobody listens.
    public func dispatch(id: String, deliver: () -> Bool, callbacks: Callbacks) {
        // Before delivering: the answer can arrive before `deliver` returns.
        lock.withLock { pending[id] = callbacks }
        guard deliver() else {
            take(id)?.onFallback()
            return
        }
        schedule(Self.timeoutMs) { [weak self] in
            self?.take(id)?.onFallback()
        }
    }

    public func complete(id: String, ok: Bool, message: String?) {
        take(id)?.onResult(ok, message)
    }

    private func take(_ id: String) -> Callbacks? {
        lock.withLock { pending.removeValue(forKey: id) }
    }
}
