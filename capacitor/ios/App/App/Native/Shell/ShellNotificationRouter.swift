import UIKit
import UserNotifications

/// Buttons of the measurement notifications go to the measurement services,
/// everything else to Capacitor's own router.
final class ShellNotificationRouter: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ShellNotificationRouter()

    private weak var base: UNUserNotificationCenterDelegate?
    /// Taps that started the app and arrived before Capacitor was there.
    private var early: [UNNotificationResponse] = []

    /// Call before the launch is finished. iOS delivers the tap that started the
    /// app right after that and drops it when there is no delegate.
    func install() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.setNotificationCategories(MeasurementNotifications.categories)
    }

    /// Call after the bridge exists: Capacitor makes its own router the delegate.
    func takeOverFromCapacitor() {
        let center = UNUserNotificationCenter.current()
        if let current = center.delegate, current !== self { base = current }
        center.delegate = self
        let responses = early
        early = []
        DispatchQueue.main.async {
            responses.forEach { self.base?.userNotificationCenter?(center, didReceive: $0, withCompletionHandler: {}) }
        }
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
        guard let base else { return completionHandler([.banner, .list, .sound]) }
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
        guard let base else {
            early.append(response)
            return completionHandler()
        }
        base.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler)
    }

    private func isMeasurement(_ notification: UNNotification) -> Bool {
        let category = notification.request.content.categoryIdentifier
        return MeasurementNotifications.categories.contains { $0.identifier == category }
    }
}
