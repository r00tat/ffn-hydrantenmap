import BackgroundTasks
import os

/// Refreshes the firecall widget now and then without a push. iOS decides when
/// the task really runs.
enum WidgetRefreshTask {
    /// Also listed under `BGTaskSchedulerPermittedIdentifiers` in Info.plist.
    static let identifier = "at.ffnd.einsatzkarte.widget-refresh"
    private static let interval: TimeInterval = 30 * 60
    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "widget-refresh")

    /// Must run before `didFinishLaunching` returns.
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: .main) { task in
            schedule()
            let work = Task {
                await EinsatzWidgetRefresher.refresh()
                task.setTaskCompleted(success: !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: interval)
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            // Expected in the simulator and with background refresh turned off.
            log.info("not scheduled: \(error.localizedDescription, privacy: .public)")
        }
    }
}
