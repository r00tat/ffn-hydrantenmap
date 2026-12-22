import UIKit
import UserNotifications

/// Buttons of the measurement notifications go to the measurement services,
/// everything else to Capacitor's own router.
final class ShellNotificationRouter: NSObject, UNUserNotificationCenterDelegate {
    private let base: UNUserNotificationCenterDelegate?

    private init(base: UNUserNotificationCenterDelegate?) {
        self.base = base
    }

    /// Call after the bridge exists: Capacitor registers itself in its `init`.
    static func install() -> ShellNotificationRouter {
        let center = UNUserNotificationCenter.current()
        let router = ShellNotificationRouter(base: center.delegate)
        center.delegate = router
        center.setNotificationCategories(MeasurementNotifications.categories)
        return router
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        if isMeasurement(notification) {
            // Status only; the app itself shows the state while it is open.
            completionHandler([.list])
            return
        }
        guard let base else { return completionHandler([]) }
        base.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if MeasurementNotifications.handle(actionIdentifier: response.actionIdentifier)
            || isMeasurement(response.notification) {
            completionHandler()
            return
        }
        guard let base else { return completionHandler() }
        base.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler)
    }

    private func isMeasurement(_ notification: UNNotification) -> Bool {
        let category = notification.request.content.categoryIdentifier
        return MeasurementNotifications.categories.contains { $0.identifier == category }
    }
}
