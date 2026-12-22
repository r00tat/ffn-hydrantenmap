import Foundation

/// Only paths of the own site: `//` and `/\` would be a foreign address in the
/// browser, and it ignores tabs and line breaks in between.
public func isOwnPath(_ path: String?) -> Bool {
    guard let path, path.hasPrefix("/"), !path.hasPrefix("//"), !path.hasPrefix("/\\") else { return false }
    return !path.unicodeScalars.contains { $0.value < 0x20 }
}

/// Links from the widgets into the app: `at.ffnd.einsatzkarte://open?path=…`
/// and `at.ffnd.einsatzkarte://widget-action?…`.
///
/// Any app or web page can open such a link. A widget action therefore only
/// ever opens a sheet that the user has to confirm; it never saves by itself.
public enum HomeScreenLink: Equatable {
    case open(path: String)
    case trupp(action: TruppAction, firecallId: String, truppId: String, truppName: String)
    case createTrupp(firecallId: String)
    case assignPerson(firecallId: String, personId: String)
    case vehicleCrew(firecallId: String, vehicleId: String)

    public static let scheme = "at.ffnd.einsatzkarte"
    private static let openHost = "open"
    private static let actionHost = "widget-action"
    private static let assignPersonAction = "assignPerson"
    private static let vehicleCrewAction = "vehicleCrew"

    public init?(url: URL) {
        guard url.scheme?.lowercased() == Self.scheme,
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return nil }
        func value(_ name: String) -> String? {
            components.queryItems?.first { $0.name == name }?.value
        }
        switch components.host {
        case Self.openHost:
            guard let path = value("path"), isOwnPath(path) else { return nil }
            self = .open(path: path)
        case Self.actionHost:
            guard let firecallId = value("firecallId").nonBlankTrimmed, let action = value("action") else { return nil }
            let target = value("targetId").nonBlankTrimmed
            switch (value("type"), action) {
            case (WidgetKind.atemschutz, AtemschutzCreateInput.action):
                self = .createTrupp(firecallId: firecallId)
            case (WidgetKind.atemschutz, _):
                guard let truppAction = TruppAction(rawValue: action), let target else { return nil }
                self = .trupp(action: truppAction, firecallId: firecallId, truppId: target, truppName: value("name") ?? "")
            case (WidgetKind.zusagen, Self.assignPersonAction):
                guard let target else { return nil }
                self = .assignPerson(firecallId: firecallId, personId: target)
            case (WidgetKind.zusagen, Self.vehicleCrewAction):
                guard let target else { return nil }
                self = .vehicleCrew(firecallId: firecallId, vehicleId: target)
            default:
                return nil
            }
        default:
            return nil
        }
    }

    public var url: URL {
        switch self {
        case let .open(path):
            return Self.build(Self.openHost, [("path", path)])
        case let .trupp(action, firecallId, truppId, truppName):
            return Self.build(Self.actionHost, [
                ("type", WidgetKind.atemschutz), ("action", action.rawValue), ("firecallId", firecallId),
                ("targetId", truppId), ("name", truppName),
            ])
        case let .createTrupp(firecallId):
            return Self.build(Self.actionHost, [
                ("type", WidgetKind.atemschutz), ("action", AtemschutzCreateInput.action), ("firecallId", firecallId),
            ])
        case let .assignPerson(firecallId, personId):
            return Self.build(Self.actionHost, [
                ("type", WidgetKind.zusagen), ("action", Self.assignPersonAction), ("firecallId", firecallId),
                ("targetId", personId),
            ])
        case let .vehicleCrew(firecallId, vehicleId):
            return Self.build(Self.actionHost, [
                ("type", WidgetKind.zusagen), ("action", Self.vehicleCrewAction), ("firecallId", firecallId),
                ("targetId", vehicleId),
            ])
        }
    }

    private static func build(_ host: String, _ items: [(String, String)]) -> URL {
        var components = URLComponents()
        components.scheme = scheme
        components.host = host
        components.queryItems = items.map { URLQueryItem(name: $0.0, value: $0.1) }
        // Scheme and host are constants and the query is encoded, so this always yields a URL.
        return components.url!
    }
}
