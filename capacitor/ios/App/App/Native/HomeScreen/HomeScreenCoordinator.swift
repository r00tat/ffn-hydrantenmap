import AppIntents
import AppShellKit
import HomeScreenKit
import SwiftUI
import UIKit

struct EinsatzkarteAppPackage: AppIntentsPackage {
    static var includedPackages: [any AppIntentsPackage.Type] { [HomeScreenKitPackage.self] }
}

/// App side of the widgets: opens pages, shows the sheets and executes the
/// buttons without input.
@MainActor
enum HomeScreenCoordinator {
    private static var loadPath: ((String) -> Void)?
    private static var pendingPath: String?

    /// Connects the buttons of the widgets. Has to run in `didFinishLaunching`:
    /// "Aktualisieren" starts the app in the background, without any view.
    static func start() {
        WidgetIntentBridge.handler = { await perform($0) }
    }

    /// Entry point for links of the widgets. `false` = not one of them.
    static func handle(url: URL, loadPath: @escaping (String) -> Void) -> Bool {
        guard let link = HomeScreenLink(url: url) else { return false }
        self.loadPath = loadPath
        switch link {
        case let .open(path): open(path)
        case let .trupp(action, firecallId, truppId, truppName):
            // The name in the link may come from anyone, the stored one is ours.
            let stored = AtemschutzWidgetStore().load()?.trupps.first { $0.id == truppId }?.name
            present { model in
                TruppActionSheet(
                    model: model, action: action, firecallId: firecallId, truppId: truppId, truppName: stored ?? truppName
                )
            }
        case let .createTrupp(firecallId): createTrupp(firecallId)
        case let .assignPerson(firecallId, personId):
            withZusagen(firecallId) { state in
                guard let person = state.persons.first(where: { $0.id == personId }) else { return false }
                present { AssignPersonSheet(model: $0, state: state, person: person) }
                return true
            }
        case let .vehicleCrew(firecallId, vehicleId):
            withZusagen(firecallId) { state in
                guard let index = ZusagenActionInput.vehicleIndex(state, vehicleId: vehicleId) else { return false }
                present { VehicleCrewSheet(model: $0, state: state, vehicleIndex: index) }
                return true
            }
        }
        return true
    }

    private static func createTrupp(_ firecallId: String) {
        let store = AtemschutzWidgetStore()
        guard let state = store.load(), state.canWrite, state.firecallId == firecallId else {
            // No write access or another firecall by now.
            return open(WidgetPath.ueberwachung)
        }
        let hints = store.loadHints()
        present { CreateTruppSheet(model: $0, firecallId: firecallId, hints: hints) }
    }

    /// - Parameter show: `false` if person or vehicle is gone from the state.
    private static func withZusagen(_ firecallId: String, show: (ZusagenWidgetState) -> Bool) {
        guard let state = ZusagenWidgetStore().load(), state.canWrite else { return open(WidgetPath.einteilung) }
        if state.firecallId != firecallId || !show(state) { targetGone(WidgetKind.zusagen) }
    }

    private static func targetGone(_ kind: String) {
        Toast.show(WidgetText.targetGone)
        HomeScreenPlugin.reload(kind)
    }

    // MARK: Pages

    private static func open(_ path: String) {
        if let loadPath {
            loadPath(path)
        } else if !loadThroughBridge(path) {
            // Opened by a button of a widget, before the web view exists.
            pendingPath = path
        }
    }

    private static func loadThroughBridge(_ path: String) -> Bool {
        guard let bridge = HomeScreenPlugin.active?.bridge, let webView = bridge.webView,
              let url = StartPath.resolve(serverURL: bridge.config.serverURL.absoluteString, path: path)
        else { return false }
        webView.load(URLRequest(url: url))
        return true
    }

    static func openPendingPath() {
        guard let path = pendingPath else { return }
        pendingPath = nil
        _ = loadThroughBridge(path)
    }

    // MARK: Requests

    /// Sends a request to the web app. `nil` = no answer in time: the request
    /// was handed over as a start action to the page of the widget.
    static func send(_ request: WidgetActionRequest) async -> (ok: Bool, message: String?)? {
        let result: (Bool, String?)? = await withCheckedContinuation { continuation in
            HomeScreenPlugin.bus.dispatch(
                id: request.id,
                deliver: { HomeScreenPlugin.deliver(request) },
                callbacks: .init(
                    onResult: { continuation.resume(returning: ($0, $1)) },
                    onFallback: { continuation.resume(returning: nil) }
                )
            )
        }
        if result == nil { handOver(request) }
        return result
    }

    /// The web app executes an ID only once, so a late answer does no harm.
    /// The new page fetches the request itself; the old one could accept it and
    /// lose it in the middle of saving.
    private static func handOver(_ request: WidgetActionRequest) {
        HomeScreenPlugin.setPendingStartAction(request)
        if let path = request.fallbackPath {
            open(path)
        } else {
            HomeScreenPlugin.notifyPendingStartAction()
        }
        Toast.show(WidgetText.openingApp)
    }

    static func text(of result: (ok: Bool, message: String?)) -> String {
        if let message = result.message, !message.allSatisfy(\.isWhitespace) { return message }
        return result.ok ? WidgetText.saved : WidgetText.failed
    }

    // MARK: Buttons without input

    private static func perform(_ action: WidgetIntentAction) async {
        switch action {
        case .refreshEinsatz:
            await EinsatzWidgetRefresher.refresh()
        case let .bereit(firecallId, truppId):
            let state = AtemschutzWidgetStore().load()
            await run(
                AtemschutzActionInput.bereitCommand(state: state, firecallId: firecallId, truppId: truppId),
                kind: WidgetKind.atemschutz
            )
        case let .quickAssign(firecallId, personId, vehicleId):
            let state = ZusagenWidgetStore().load()
            let person = state?.persons.first { $0.id == personId }?.name
            let vehicle = state?.vehicles.first { $0.id == vehicleId }?.name
            await run(
                ZusagenActionInput.quickAssignCommand(
                    state: state, firecallId: firecallId, personId: personId, vehicleId: vehicleId
                ),
                kind: WidgetKind.zusagen,
                progress: WidgetText.quickTitle(person ?? "", vehicle ?? "")
            )
        case .propose:
            await run(
                ZusagenActionInput.proposeCommand(state: ZusagenWidgetStore().load()), kind: WidgetKind.zusagen,
                progress: WidgetText.proposing
            )
        case .refreshZusagen:
            await run(
                ZusagenActionInput.refreshCommand(state: ZusagenWidgetStore().load()), kind: WidgetKind.zusagen,
                reportsSuccess: false
            )
        }
    }

    private static func run(
        _ command: WidgetCommand, kind: String, progress: String? = nil, reportsSuccess: Bool = true
    ) async {
        switch command {
        case let .dispatch(request):
            if let progress { Toast.show(progress) }
            guard let result = await send(request) else { return }
            if !result.ok || reportsSuccess { Toast.show(text(of: result)) }
        case let .openPath(path): open(path)
        case .targetGone: targetGone(kind)
        case .ignored: break
        }
    }

    // MARK: Presenting

    private static weak var currentSheet: UIViewController?

    private static func present(_ content: @escaping (WidgetRequestModel) -> some View) {
        Task {
            // On a cold start the link arrives before the window is on screen.
            for _ in 0..<50 where topViewController() == nil {
                try? await Task.sleep(for: .milliseconds(100))
            }
            if let sheet = currentSheet, sheet.presentingViewController != nil {
                await withCheckedContinuation { done in sheet.dismiss(animated: false) { done.resume() } }
            }
            guard let top = topViewController() else { return }
            let model = WidgetRequestModel()
            let host = WidgetSheetController(rootView: content(model))
            host.onDismiss = { model.disappeared() }
            model.close = { [weak host] in host?.dismiss(animated: true) }
            host.sheetPresentationController?.detents = [.medium(), .large()]
            host.sheetPresentationController?.prefersGrabberVisible = true
            currentSheet = host
            top.present(host, animated: true)
        }
    }

    static func showPinHint(label: String) {
        let alert = UIAlertController(
            title: WidgetText.pinTitle(label), message: WidgetText.pinHint, preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: WidgetText.ok, style: .default))
        topViewController()?.present(alert, animated: true)
    }

    fileprivate static var keyWindow: UIWindow? {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .filter { $0.activationState != .background }
            .compactMap(\.keyWindow)
            .first
    }

    private static func topViewController() -> UIViewController? {
        var top = keyWindow?.rootViewController
        while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
        return top
    }
}

/// Short message above everything else, like Android's toast.
@MainActor
enum Toast {
    private static weak var current: UIView?

    static func show(_ text: String) {
        Task {
            // Directly after the start there is no window yet.
            for _ in 0..<50 where HomeScreenCoordinator.keyWindow == nil {
                try? await Task.sleep(for: .milliseconds(100))
            }
            guard let window = HomeScreenCoordinator.keyWindow else { return }
            current?.removeFromSuperview()
            let view = makeView(text)
            current = view
            window.addSubview(view)
            NSLayoutConstraint.activate([
                view.centerXAnchor.constraint(equalTo: window.centerXAnchor),
                view.bottomAnchor.constraint(equalTo: window.safeAreaLayoutGuide.bottomAnchor, constant: -48),
                view.widthAnchor.constraint(lessThanOrEqualTo: window.widthAnchor, constant: -48),
            ])
            UIAccessibility.post(notification: .announcement, argument: text)
            try? await Task.sleep(for: .seconds(3.5))
            UIView.animate(withDuration: 0.3, animations: { view.alpha = 0 }, completion: { _ in view.removeFromSuperview() })
        }
    }

    private static func makeView(_ text: String) -> UIView {
        let label = UILabel()
        label.text = text
        label.font = .preferredFont(forTextStyle: .subheadline)
        label.textColor = .white
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        let view = UIView()
        view.backgroundColor = UIColor(white: 0.15, alpha: 0.95)
        view.layer.cornerRadius = 16
        view.isUserInteractionEnabled = false
        view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.topAnchor.constraint(equalTo: view.topAnchor, constant: 10),
            label.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -10),
            label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
        ])
        return view
    }
}
