import Capacitor
import FirebaseCore
import FirebaseMessaging
import HomeScreenKit
import os
import UIKit
import WidgetKit

/// Bridge of the web app to the home screen (`src/lib/nativeHomeScreen.ts`):
/// states of the widgets, choices of the Schnellstart widget and the requests
/// of the widget sheets.
@objc(HomeScreenPlugin)
final class HomeScreenPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HomeScreenPlugin"
    let jsName = "HomeScreen"
    let pluginMethods: [CAPPluginMethod] = [
        "updateEinsatz", "updateLaunchMenu", "isPinShortcutSupported", "pinShortcut", "getWidgetRegistration",
        "updateAtemschutz", "updateAtemschutzHints", "updateZusagen", "completeWidgetAction", "takePendingWidgetAction",
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private static let actionEvent = "widgetAction"
    private static let registrationEvent = "widgetRegistrationChanged"
    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "home-screen")

    /// The loaded plugin. Main thread only.
    private(set) static weak var active: HomeScreenPlugin?

    static let bus = WidgetActionBus { delayMs, block in
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(Int(delayMs)), execute: block)
    }

    private static let pendingLock = NSLock()
    private static var pendingRequest: WidgetActionRequest?

    /// Request the app was opened with; the page fetches it once it is loaded.
    static func setPendingStartAction(_ request: WidgetActionRequest?) {
        pendingLock.withLock { pendingRequest = request }
    }

    private static func takePendingStartAction() -> WidgetActionRequest? {
        pendingLock.withLock {
            defer { pendingRequest = nil }
            return pendingRequest
        }
    }

    override func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(didBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil
        )
        DispatchQueue.main.async {
            Self.active = self
            HomeScreenCoordinator.start()
            HomeScreenCoordinator.openPendingPath()
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: States of the widgets

    @objc func updateEinsatz(_ call: CAPPluginCall) {
        guard let id = nonBlank(call, "id") else { return call.reject("id required") }
        let store = EinsatzWidgetStore()
        store.firestoreDb = call.getString("firestoreDb") ?? ""
        store.save(EinsatzWidgetData(
            id: id,
            name: call.getString("name") ?? "",
            art: call.getString("art") ?? "einsatz",
            description: call.getString("description") ?? "",
            dateMs: call.getDouble("dateMs").map { Int64($0) },
            abrueckenMs: call.getDouble("abrueckenMs").map { Int64($0) },
            updatedAtMs: Date().ms
        ))
        Self.reload(WidgetKind.einsatz)
        call.resolve()
    }

    /// Menu of the web app as the choices of the Schnellstart widget
    /// (`src/common/launchMenu.ts`). Unsuitable entries are dropped silently.
    @objc func updateLaunchMenu(_ call: CAPPluginCall) {
        let store = LaunchCatalogStore()
        let sections = LaunchCatalogStore.parse(call.getArray("sections"))
        if sections != store.menu() {
            store.saveMenu(sections)
            Self.reload(WidgetKind.quickLaunch)
        }
        call.resolve()
    }

    @objc func updateAtemschutz(_ call: CAPPluginCall) {
        guard let state = json(call, "state") else { return call.reject("state required") }
        guard AtemschutzWidgetStore().save(state) else { return call.reject("invalid state") }
        Self.reload(WidgetKind.atemschutz)
        call.resolve()
    }

    @objc func updateAtemschutzHints(_ call: CAPPluginCall) {
        guard let hints = json(call, "hints") else { return call.reject("hints required") }
        guard AtemschutzWidgetStore().saveHints(hints) else { return call.reject("invalid hints") }
        call.resolve()
    }

    @objc func updateZusagen(_ call: CAPPluginCall) {
        guard let state = json(call, "state") else { return call.reject("state required") }
        guard ZusagenWidgetStore().save(state) else { return call.reject("invalid state") }
        Self.reload(WidgetKind.zusagen)
        call.resolve()
    }

    // MARK: Pinning

    /// iOS has no pinned shortcuts. The page becomes a choice of the
    /// Schnellstart widget instead, and a hint explains how to add it.
    @objc func isPinShortcutSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": true])
    }

    @objc func pinShortcut(_ call: CAPPluginCall) {
        guard let id = nonBlank(call, "id"), let label = nonBlank(call, "label") else {
            return call.reject("id and label required")
        }
        guard let path = call.getString("path"), LaunchCatalogStore().pin(id: id, label: label, path: path) else {
            return call.reject("path must be a path of the app")
        }
        Self.reload(WidgetKind.quickLaunch)
        DispatchQueue.main.async { HomeScreenCoordinator.showPinHint(label: label) }
        call.resolve()
    }

    // MARK: Registration for the widget messages

    @objc func getWidgetRegistration(_ call: CAPPluginCall) {
        let store = WidgetDeviceStore()
        if store.token.isEmpty { fetchToken() }
        Self.readPlacedWidgets { widgets, _ in
            call.resolve([
                "installationId": store.installationId(), "token": store.token, "widgets": widgets, "platform": "ios",
            ])
        }
    }

    /// The token arrives asynchronously; `widgetRegistrationChanged` makes the
    /// web app ask again.
    private func fetchToken() {
        guard FirebaseApp.app() != nil else { return }
        Messaging.messaging().token { token, error in
            if let error {
                Self.log.notice("FCM token unavailable: \(error.localizedDescription, privacy: .public)")
            } else {
                Self.tokenChanged(token)
            }
        }
    }

    /// Called from the `MessagingDelegate`.
    static func tokenChanged(_ token: String?) {
        if WidgetDeviceStore().saveToken(token) { emitRegistrationChanged() }
    }

    /// iOS does not report when a widget is added or removed. That happens on
    /// the home screen, so the next time the app becomes active is early enough.
    @objc private func didBecomeActive() {
        Self.readPlacedWidgets { _, changed in
            if changed { Self.emitRegistrationChanged() }
        }
    }

    private static func readPlacedWidgets(_ completion: @escaping (_ widgets: [String], _ changed: Bool) -> Void) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            let store = WidgetDeviceStore()
            guard case let .success(infos) = result else { return completion(store.widgets, false) }
            let (changed, removed) = store.updateWidgets(kinds: infos.map(\.kind))
            if removed.contains(WidgetKind.atemschutz) { AtemschutzWidgetStore().clear() }
            if removed.contains(WidgetKind.zusagen) { ZusagenWidgetStore().clear() }
            completion(store.widgets, changed)
        }
    }

    private static func emitRegistrationChanged() {
        DispatchQueue.main.async { active?.notifyListeners(registrationEvent, data: [:]) }
    }

    // MARK: Requests of the widgets

    @objc func completeWidgetAction(_ call: CAPPluginCall) {
        guard let id = nonBlank(call, "id") else { return call.reject("id required") }
        Self.bus.complete(id: id, ok: call.getBool("ok") ?? false, message: call.getString("message"))
        call.resolve()
    }

    @objc func takePendingWidgetAction(_ call: CAPPluginCall) {
        call.resolve(Self.takePendingStartAction().map { ["request": $0.jsonObject] } ?? [:])
    }

    /// `false` if the web app does not listen. Main thread only.
    static func deliver(_ request: WidgetActionRequest, fromStart: Bool = false) -> Bool {
        guard let active, active.hasListeners(actionEvent) else { return false }
        var data = request.jsonObject
        // The sheet is closed by then, so the web app shows the result itself.
        if fromStart { data["fromStart"] = true }
        active.notifyListeners(actionEvent, data: data)
        return true
    }

    /// For a page that stays open: hands the pending request over right away.
    static func notifyPendingStartAction() {
        guard let request = takePendingStartAction() else { return }
        if !deliver(request, fromStart: true) { setPendingStartAction(request) }
    }

    // MARK: Helpers

    static func reload(_ kind: String) {
        WidgetCenter.shared.reloadTimelines(ofKind: kind)
    }

    private func nonBlank(_ call: CAPPluginCall, _ key: String) -> String? {
        guard let value = call.getString(key), !value.allSatisfy(\.isWhitespace) else { return nil }
        return value
    }

    private func json(_ call: CAPPluginCall, _ key: String) -> String? {
        guard let object = call.getObject(key), JSONSerialization.isValidJSONObject(object),
              let data = try? JSONSerialization.data(withJSONObject: object)
        else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}
