import Foundation

/// Registration of this device for the widget messages: one ID per
/// installation, the FCM token and the types of the placed widgets.
public final class WidgetDeviceStore {
    private let defaults: UserDefaults
    private let idKey = "widget_device.installation_id"
    private let tokenKey = "widget_device.fcm_token"
    private let widgetsKey = "widget_device.widgets"

    public init(defaults: UserDefaults = AppGroup.defaults) {
        self.defaults = defaults
    }

    public func installationId() -> String {
        StoreLock.sync {
            if let id = defaults.string(forKey: idKey) { return id }
            let id = UUID().uuidString.lowercased()
            defaults.set(id, forKey: idKey)
            return id
        }
    }

    public var token: String { defaults.string(forKey: tokenKey) ?? "" }

    /// `true` if the token is new. FCM reports it on every start.
    public func saveToken(_ token: String?) -> Bool {
        let token = token ?? ""
        return StoreLock.sync {
            guard token != self.token else { return false }
            defaults.set(token, forKey: tokenKey)
            return true
        }
    }

    /// Placed data widgets as last seen, in the order of the server's types.
    public var widgets: [String] { defaults.stringArray(forKey: widgetsKey) ?? [] }

    /// Takes over the kinds WidgetKit reports. iOS has no callback for adding
    /// or removing a widget, so the change is found by comparing.
    public func updateWidgets(kinds: some Sequence<String>) -> (changed: Bool, removed: [String]) {
        let present = Set(kinds)
        let now = WidgetKind.dataKinds.filter(present.contains)
        return StoreLock.sync {
            let before = widgets
            guard now != before else { return (false, []) }
            defaults.set(now, forKey: widgetsKey)
            return (true, before.filter { !now.contains($0) })
        }
    }
}

/// Data message to the widgets (`WidgetPushData` in src/common/widgetPush.ts).
public struct WidgetPush: Equatable {
    public let type: String
    public let firecallId: String
    public let payload: String
    public let revoked: Bool

    /// `nil` if the message is not meant for the widgets.
    public init?(userInfo: [AnyHashable: Any]) {
        guard let type = userInfo["type"] as? String, WidgetKind.dataKinds.contains(type) else { return nil }
        self.type = type
        firecallId = userInfo["firecallId"] as? String ?? ""
        payload = userInfo["payload"] as? String ?? ""
        revoked = userInfo["revoked"] as? String == "1"
    }

    public func apply(defaults: UserDefaults = AppGroup.defaults) {
        switch type {
        case WidgetKind.atemschutz:
            AtemschutzWidgetStore(defaults: defaults).applyPush(firecallId: firecallId, payload: payload, revoked: revoked)
        case WidgetKind.zusagen:
            ZusagenWidgetStore(defaults: defaults).applyPush(firecallId: firecallId, payload: payload, revoked: revoked)
        default:
            break
        }
    }
}
