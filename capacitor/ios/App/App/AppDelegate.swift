import FirebaseAppCheck
import FirebaseCore
import FirebaseMessaging
import os
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, MessagingDelegate {
    private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "app")

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        // Before the first Firebase call. The app may be started in the
        // background by a push or by Bluetooth, without any view.
        AppCheck.setAppCheckProviderFactory(EinsatzkarteAppCheckFactory())
        FirebaseApp.configure()
        Messaging.messaging().delegate = self
        // Silent pushes for the widgets need no permission from the user.
        application.registerForRemoteNotifications()
        WidgetRefreshTask.register()
        HomeScreenCoordinator.start()
        ShellNotificationRouter.shared.install()
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting session: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: "Default", sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // Without the push entitlement (no developer account) this is the normal
        // case; the widgets then refresh only through the app itself.
        log.notice("no remote notifications: \(error.localizedDescription, privacy: .public)")
    }

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        completionHandler(WidgetPushHandler.handle(userInfo: userInfo) ? .newData : .noData)
    }

    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        HomeScreenPlugin.tokenChanged(fcmToken)
    }

    func applicationWillTerminate(_ application: UIApplication) {
        MeasurementNotifications.shutDownAll()
    }
}
