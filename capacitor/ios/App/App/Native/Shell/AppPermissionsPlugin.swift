import Capacitor
import CoreBluetooth
import CoreLocation
import UserNotifications

/// Counterpart of `AppPermissionsPlugin.kt`. iOS asks only once per permission,
/// so a refusal is always `permanentlyDenied` and leads to the settings.
@objc(AppPermissionsPlugin)
final class AppPermissionsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppPermissionsPlugin"
    let jsName = "AppPermissions"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
    ]

    private enum State: String {
        case granted, prompt, permanentlyDenied
    }

    private var locationRequest: LocationRequest?
    private var bluetoothRequest: BluetoothRequest?
    /// Everybody waiting for the open dialog, by permission. Main thread only.
    private var waiting: [String: [() -> Void]] = [:]

    @objc func checkPermission(_ call: CAPPluginCall) {
        guard let type = call.getString("type") else { return call.reject("type required") }
        DispatchQueue.main.async {
            self.state(of: type) { call.resolve(["state": $0.rawValue]) }
        }
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        guard let type = call.getString("type") else { return call.reject("type required") }
        DispatchQueue.main.async {
            self.state(of: type) { current in
                // Only an open question shows a dialog; anything else would
                // leave the call waiting for a callback that never comes.
                guard current == .prompt else { return call.resolve(["state": current.rawValue]) }
                self.request(type) {
                    self.state(of: type) { call.resolve(["state": $0.rawValue]) }
                }
            }
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                return call.reject("settings unavailable")
            }
            UIApplication.shared.open(url) { _ in call.resolve() }
        }
    }

    private func state(of type: String, _ completion: @escaping (State) -> Void) {
        switch type {
        case "location":
            switch CLLocationManager().authorizationStatus {
            case .authorizedAlways, .authorizedWhenInUse: completion(.granted)
            case .notDetermined: completion(.prompt)
            default: completion(.permanentlyDenied)
            }
        case "bluetooth":
            switch CBManager.authorization {
            case .allowedAlways: completion(.granted)
            case .notDetermined: completion(.prompt)
            default: completion(.permanentlyDenied)
            }
        case "notifications":
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                DispatchQueue.main.async {
                    switch settings.authorizationStatus {
                    case .notDetermined: completion(.prompt)
                    case .denied: completion(.permanentlyDenied)
                    default: completion(.granted)
                    }
                }
            }
        default:
            completion(.granted)
        }
    }

    private func request(_ type: String, _ done: @escaping () -> Void) {
        waiting[type, default: []].append(done)
        // A second request joins the dialog that is already open.
        guard waiting[type]?.count == 1 else { return }
        let answered = { [weak self] in
            guard let self else { return }
            self.waiting.removeValue(forKey: type)?.forEach { $0() }
        }
        switch type {
        case "location":
            locationRequest = LocationRequest { [weak self] in
                self?.locationRequest = nil
                answered()
            }
        case "bluetooth":
            bluetoothRequest = BluetoothRequest { [weak self] in
                self?.bluetoothRequest = nil
                answered()
            }
        default:
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                DispatchQueue.main.async(execute: answered)
            }
        }
    }
}

private final class LocationRequest: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private let done: () -> Void

    init(done: @escaping () -> Void) {
        self.done = done
        super.init()
        manager.delegate = self
        manager.requestWhenInUseAuthorization()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        // Also called once right after setting the delegate, still undecided.
        guard manager.authorizationStatus != .notDetermined else { return }
        manager.delegate = nil
        done()
    }
}

private final class BluetoothRequest: NSObject, CBCentralManagerDelegate {
    private var manager: CBCentralManager?
    private let done: () -> Void

    init(done: @escaping () -> Void) {
        self.done = done
        super.init()
        // Creating the manager is what triggers the system dialog.
        manager = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard CBManager.authorization != .notDetermined else { return }
        central.delegate = nil
        done()
    }
}
