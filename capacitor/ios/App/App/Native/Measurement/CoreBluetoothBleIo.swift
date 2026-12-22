import CoreBluetooth
import MeasurementKit

/// Radiacode link for `BluetoothTransport`. Service and characteristics are
/// those of `radiacode-python`. iOS negotiates MTU and connection interval
/// itself, so there is nothing to request here.
final class CoreBluetoothBleIo: BleIo {
    private static let service = CBUUID(string: "e63215e5-7003-49d8-96b0-b024798fb901")
    private static let writeChar = CBUUID(string: "e63215e6-7003-49d8-96b0-b024798fb901")
    private static let notifyChar = CBUUID(string: "e63215e7-7003-49d8-96b0-b024798fb901")
    private static let writeTimeout: TimeInterval = 2

    private let central: BleCentral
    private let deviceAddress: String
    private let lock = NSLock()
    private var link: BlePeripheral?
    private var target: CBCharacteristic?
    private var closed = false
    private var connectionLostListener: (() -> Void)?

    init(central: BleCentral, deviceAddress: String) {
        self.central = central
        self.deviceAddress = deviceAddress
    }

    func connect(
        notificationListener: @escaping ([UInt8]) -> Void,
        connectionLostListener: @escaping () -> Void,
        connectTimeoutMs: Int64
    ) throws {
        guard let identifier = UUID(uuidString: deviceAddress) else {
            throw DeviceNotFound("Bad device id: \(deviceAddress)")
        }
        let link = BlePeripheral(
            identifier, central: central,
            onNotification: { characteristic, data in
                if characteristic.uuid == Self.notifyChar { notificationListener([UInt8](data)) }
            },
            onLost: { _ in connectionLostListener() }
        )
        let accepted = lock.withLock {
            if closed { return false }
            self.link = link
            self.connectionLostListener = connectionLostListener
            return true
        }
        guard accepted else { throw DeviceNotFound("Connect cancelled") }

        let deadline = Date(timeIntervalSinceNow: Double(connectTimeoutMs) / 1_000)
        func remaining() -> TimeInterval { max(0, deadline.timeIntervalSinceNow) }
        do {
            try link.connect(timeout: remaining())
            try link.discover([Self.service], timeout: remaining())
            guard let write = link.characteristics(Self.service, Self.writeChar).first,
                  let notify = link.characteristics(Self.service, Self.notifyChar).first else {
                throw BleError.missing("Radiacode characteristics")
            }
            try link.subscribe(notify, timeout: remaining())
            try link.finishSetup()
            lock.withLock { target = write }
        } catch {
            link.close()
            throw DeviceNotFound("Connect failed: \(error.localizedDescription)", error)
        }
    }

    func write(_ bytes: [UInt8]) throws {
        let (link, target) = lock.withLock { (self.link, self.target) }
        guard let link, let target else { throw ConnectionClosed("No connection") }
        do {
            try link.writeWithoutResponse(Data(bytes), target, timeout: Self.writeTimeout)
        } catch {
            throw ConnectionClosed("Write failed: \(error.localizedDescription)", error)
        }
    }

    func close() { release()?.close() }

    /// Ends the connection from outside while the transport or its handshake may
    /// still wait for an answer.
    func abort() {
        let listener = lock.withLock { connectionLostListener }
        close()
        listener?()
    }

    private func release() -> BlePeripheral? {
        lock.withLock {
            closed = true
            defer {
                link = nil
                target = nil
                connectionLostListener = nil
            }
            return link
        }
    }
}
