import HomeScreenKit

/// Data messages to the widgets (src/server/widgets/sendWidgetUpdate.ts).
enum WidgetPushHandler {
    /// `false` if the message is not meant for the widgets.
    @discardableResult
    static func handle(userInfo: [AnyHashable: Any]) -> Bool {
        guard let push = WidgetPush(userInfo: userInfo) else { return false }
        push.apply()
        HomeScreenPlugin.reload(push.type)
        return true
    }
}
