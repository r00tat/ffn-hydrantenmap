import UIKit
import UserNotifications

/// Stands in for Android's ongoing notification: a silent one per service that
/// is only there while the app is in the background and a mode is active.
///
/// It shows the state but no numbers. iOS cannot keep a notification current
/// quietly, and an old measured value must not look like a current one.
enum MeasurementNotifications {
    enum Service: String, CaseIterable {
        case background = "measurement.background"
        case gasDetector = "measurement.gasdetector"
    }

    enum Action: String, CaseIterable {
        case disconnect = "measurement.radiacode.disconnect"
        case cancelConnect = "measurement.radiacode.cancelConnect"
        case stopTrack = "measurement.radiacode.stopTrack"
        case gasDisconnect = "measurement.gasdetector.disconnect"
        case gasStopTrack = "measurement.gasdetector.stopTrack"

        fileprivate var title: String {
            switch self {
            case .disconnect: return "Radiacode trennen"
            case .cancelConnect: return "Verbindung abbrechen"
            case .stopTrack: return "Tracking beenden"
            case .gasDisconnect: return "Gasmessgerät trennen"
            case .gasStopTrack: return "Aufzeichnung beenden"
            }
        }
    }

    struct Content: Equatable {
        static let backgroundHint = "Läuft im Hintergrund · zum Beenden tippen"

        var title: String
        var body: String
        var actions: [Action]
    }

    static let categories: Set<UNNotificationCategory> = {
        let combinations: [[Action]] = [
            [], [.disconnect], [.cancelConnect], [.stopTrack], [.disconnect, .stopTrack], [.cancelConnect, .stopTrack],
            [.gasDisconnect], [.gasDisconnect, .gasStopTrack],
        ]
        return Set(combinations.map { actions in
            UNNotificationCategory(
                identifier: categoryIdentifier(actions),
                actions: actions.map { UNNotificationAction(identifier: $0.rawValue, title: $0.title) },
                intentIdentifiers: []
            )
        })
    }()

    /// - Returns: false if the action does not belong to a measurement notification.
    static func handle(actionIdentifier: String) -> Bool {
        guard let action = Action(rawValue: actionIdentifier) else { return false }
        // The action can end the last mode, and with it the reason for iOS to
        // keep the app running.
        let task = UIApplication.shared.beginBackgroundTask()
        MeasurementQueue.shared.async {
            // iOS has removed the notification the user just answered.
            posted.removeAll()
            switch action {
            case .disconnect, .cancelConnect: BackgroundMeasurementService.shared.disconnectFromNotification()
            case .stopTrack: BackgroundMeasurementService.shared.stopTracksFromNotification()
            case .gasDisconnect: GasDetectorService.shared.disconnectFromNotification()
            case .gasStopTrack: GasDetectorService.shared.stopTrack()
            }
            sync()
            DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(task) }
        }
        return true
    }

    /// Ends all modes when the app terminates. Main thread; waits a moment so
    /// that the shared live location disappears from the maps of the others.
    static func shutDownAll() {
        var finished = false
        MeasurementQueue.shared.async {
            GasDetectorService.shared.shutDown()
            BackgroundMeasurementService.shared.shutDown { DispatchQueue.main.async { finished = true } }
        }
        let deadline = Date(timeIntervalSinceNow: 1.5)
        while !finished && Date() < deadline {
            RunLoop.current.run(mode: .default, before: Date(timeIntervalSinceNow: 0.05))
        }
        removeAll()
    }

    private static func removeAll() {
        let ids = Service.allCases.map(\.rawValue) + [Watchdog.identifier]
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
    }

    /// A killed or suspended app cannot take back "wird aufgezeichnet". This
    /// notification lies a few minutes ahead and is moved on as long as the app
    /// runs, so it appears exactly when nobody records any more.
    private enum Watchdog {
        static let identifier = "measurement.watchdog"
        static let delay: TimeInterval = 5 * 60
        static let renewal: TimeInterval = 60
    }

    // MARK: State, only on MeasurementQueue.shared

    private static var wanted: [Service: Content] = [:]
    private static var posted: [Service: Content] = [:]
    private static var inBackground = false
    private static var watchdog: DispatchSourceTimer?

    /// `nil` when the service has no active mode any more.
    static func update(_ service: Service, _ content: Content?) {
        wanted[service] = content
        sync()
    }

    /// Follows the app state from now on and clears what a killed process left
    /// behind. Repeated calls do nothing.
    static func activate() { _ = activation }

    private static let activation: Void = {
        let center = NotificationCenter.default
        let changes = [
            (UIApplication.didEnterBackgroundNotification, true),
            (UIApplication.willEnterForegroundNotification, false),
        ]
        for (name, background) in changes {
            center.addObserver(forName: name, object: nil, queue: nil) { _ in setInBackground(background) }
        }
        removeAll()
        DispatchQueue.main.async {
            if UIApplication.shared.applicationState == .background { setInBackground(true) }
        }
    }()

    private static func setInBackground(_ background: Bool) {
        MeasurementQueue.shared.async {
            inBackground = background
            sync()
        }
    }

    /// A gas detector without a recording does not keep the app awake, being
    /// suspended is normal then.
    private static func syncWatchdog() {
        let isRecording = wanted[.background] != nil
            || wanted[.gasDetector]?.actions.contains(.gasStopTrack) == true
        guard inBackground && isRecording else {
            guard watchdog != nil else { return }
            watchdog?.cancel()
            watchdog = nil
            let center = UNUserNotificationCenter.current()
            center.removePendingNotificationRequests(withIdentifiers: [Watchdog.identifier])
            center.removeDeliveredNotifications(withIdentifiers: [Watchdog.identifier])
            return
        }
        guard watchdog == nil else { return }
        let timer = DispatchSource.makeTimerSource(queue: MeasurementQueue.shared)
        timer.schedule(deadline: .now(), repeating: Watchdog.renewal)
        timer.setEventHandler {
            let content = UNMutableNotificationContent()
            content.title = "Aufzeichnung unterbrochen"
            content.body = "iOS hat die Einsatzkarte angehalten oder beendet. "
                + "Öffne die App und prüfe Messung, Aufzeichnung und Live-Standort."
            content.sound = .default
            content.categoryIdentifier = categoryIdentifier([])
            UNUserNotificationCenter.current().add(UNNotificationRequest(
                identifier: Watchdog.identifier, content: content,
                trigger: UNTimeIntervalNotificationTrigger(timeInterval: Watchdog.delay, repeats: false)
            ))
        }
        watchdog = timer
        timer.resume()
    }

    private static func sync() {
        syncWatchdog()
        let center = UNUserNotificationCenter.current()
        for service in Service.allCases {
            let content = inBackground ? wanted[service] : nil
            guard content != posted[service] else { continue }
            posted[service] = content
            guard let content else {
                center.removePendingNotificationRequests(withIdentifiers: [service.rawValue])
                center.removeDeliveredNotifications(withIdentifiers: [service.rawValue])
                continue
            }
            let notification = UNMutableNotificationContent()
            notification.title = content.title
            notification.body = content.body
            notification.categoryIdentifier = categoryIdentifier(content.actions)
            notification.interruptionLevel = .passive
            // Same identifier: replaces the previous one. Fails without the
            // permission, the measurement itself does not depend on it.
            center.add(UNNotificationRequest(identifier: service.rawValue, content: notification, trigger: nil))
        }
    }

    private static func categoryIdentifier(_ actions: [Action]) -> String {
        (["measurement"] + actions.map(\.rawValue)).joined(separator: "+")
    }
}
