import CoreBluetooth
import os

enum BleError: Error, LocalizedError {
    case unavailable(String)
    case timeout(String)
    case disconnected(Error?)
    /// The device replaced its services, all characteristics are invalid.
    case servicesChanged
    case closed
    case missing(String)

    var errorDescription: String? {
        switch self {
        case .unavailable(let reason): return reason
        case .timeout(let operation): return "\(operation) timed out"
        case .disconnected(let cause): return "disconnected: \(cause?.localizedDescription ?? "no reason given")"
        case .servicesChanged: return "services changed"
        case .closed: return "connection closed"
        case .missing(let what): return "\(what) not found"
        }
    }

    /// True if the device refuses access because it is not, or no longer, paired.
    static func isPairingError(_ error: Error) -> Bool {
        if case .disconnected(let cause?) = error as? BleError { return isPairingError(cause) }
        if let att = error as? CBATTError {
            return [
                .insufficientAuthentication, .insufficientAuthorization,
                .insufficientEncryption, .insufficientEncryptionKeySize,
            ].contains(att.code)
        }
        if let cb = error as? CBError {
            return [.peerRemovedPairingInformation, .encryptionTimedOut].contains(cb.code)
        }
        return false
    }

    /// True if the device itself has deleted the pairing.
    static func isPairingRemoved(_ error: Error) -> Bool {
        if case .disconnected(let cause?) = error as? BleError { return isPairingRemoved(cause) }
        return (error as? CBError)?.code == .peerRemovedPairingInformation
    }
}

/// One central manager on its own queue. Created on first use, because creating
/// it is what makes iOS ask for the Bluetooth permission.
final class BleCentral: NSObject, CBCentralManagerDelegate {
    private static let disconnectTimeout: TimeInterval = 2

    let queue: DispatchQueue
    private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "BleCentral")
    private var manager: CBCentralManager!
    /// Open links by peripheral. Only touched on `queue`, like everything below.
    private var links: [UUID: BlePeripheral] = [:]
    /// Cancelled connections whose disconnect event is still to come. It must
    /// not be taken for the end of a new connection to the same device.
    private var closing: Set<UUID> = []

    init(label: String) {
        queue = DispatchQueue(label: label, qos: .userInitiated)
        super.init()
        manager = CBCentralManager(
            delegate: self, queue: queue, options: [CBCentralManagerOptionShowPowerAlertKey: false]
        )
    }

    func connect(_ link: BlePeripheral) {
        links[link.identifier] = link
        guard closing.contains(link.identifier) else { return connectNow(link) }
        queue.asyncAfter(deadline: .now() + Self.disconnectTimeout) { [weak self] in
            guard let self, self.closing.remove(link.identifier) != nil else { return }
            self.connectPending(link.identifier)
        }
    }

    func close(_ link: BlePeripheral) {
        // A newer link to the same device may already have taken the place.
        if links[link.identifier] === link { links[link.identifier] = nil }
        guard let peripheral = link.peripheral else { return }
        if peripheral.state == .connected { closing.insert(link.identifier) }
        if manager.state == .poweredOn { manager.cancelPeripheralConnection(peripheral) }
    }

    private func connectPending(_ identifier: UUID) {
        if let link = links[identifier], link.peripheral == nil { connectNow(link) }
    }

    /// Without Bluetooth the link waits here until it is switched on or the
    /// caller's timeout ends the attempt.
    private func connectNow(_ link: BlePeripheral) {
        if [.denied, .restricted].contains(CBManager.authorization) || manager.state == .unsupported {
            return link.didFail(BleError.unavailable("Bluetooth not available"))
        }
        guard manager.state == .poweredOn else { return }
        guard let peripheral = manager.retrievePeripherals(withIdentifiers: [link.identifier]).first else {
            return link.didFail(BleError.missing("device \(link.identifier.uuidString)"))
        }
        link.attach(peripheral)
        manager.connect(peripheral)
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        log.info("state \(central.state.rawValue)")
        if central.state == .poweredOn || CBManager.authorization == .denied {
            links.keys.forEach(connectPending)
            return
        }
        // iOS reports no disconnect for the single devices in this case.
        closing.removeAll()
        links.values.filter { $0.peripheral != nil }.forEach {
            $0.didFail(BleError.unavailable("Bluetooth switched off"))
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        links[peripheral.identifier]?.didConnect()
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        links[peripheral.identifier]?.didFail(BleError.disconnected(error))
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if closing.remove(peripheral.identifier) != nil { return connectPending(peripheral.identifier) }
        links[peripheral.identifier]?.didDisconnect(error)
    }
}
