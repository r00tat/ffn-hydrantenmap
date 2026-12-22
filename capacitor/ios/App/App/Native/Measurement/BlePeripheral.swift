import CoreBluetooth
import os

/// One connection attempt to one device, with blocking operations for a worker
/// queue. One operation at a time; `close()` ends a waiting one from any thread.
/// An instance is dead after it failed, disconnected or was closed.
///
/// Characteristics are always passed as objects: the gas detector uses the same
/// UUID for all its channels.
final class BlePeripheral: NSObject, CBPeripheralDelegate {
    private enum Operation: Hashable {
        case connect
        case services
        case characteristics(ObjectIdentifier)
        case descriptors(ObjectIdentifier)
        case read(ObjectIdentifier)
        case subscribe(ObjectIdentifier)
        case write
    }

    let identifier: UUID
    /// Called on the Bluetooth queue.
    private let onNotification: (CBCharacteristic, Data) -> Void
    /// Called once, and only if the connection ends after ``finishSetup()``.
    private let onLost: (Error) -> Void
    private let central: BleCentral

    /// Only touched on `central.queue`.
    private(set) var peripheral: CBPeripheral?
    private var didWrite = false
    private var waitingWrite: (data: Data, characteristic: CBCharacteristic)?

    /// Guards everything below.
    private let condition = NSCondition()
    private var pending: Operation?
    private var result: Result<Data?, Error>?
    private var end: Error?
    private var isSetUp = false

    init(
        _ identifier: UUID, central: BleCentral,
        onNotification: @escaping (CBCharacteristic, Data) -> Void,
        onLost: @escaping (Error) -> Void
    ) {
        self.identifier = identifier
        self.central = central
        self.onNotification = onNotification
        self.onLost = onLost
    }

    // MARK: Blocking operations

    func connect(timeout: TimeInterval) throws {
        try perform(.connect, timeout: timeout) { [central] in central.connect(self) }
    }

    /// Finds the given services with all their characteristics. A service the
    /// device does not have is not an error.
    func discover(_ services: [CBUUID], timeout: TimeInterval) throws {
        try perform(.services, timeout: timeout) { self.peripheral?.discoverServices(services) }
        for service in central.queue.sync(execute: { peripheral?.services ?? [] }) where services.contains(service.uuid) {
            try perform(.characteristics(ObjectIdentifier(service)), timeout: timeout) {
                self.peripheral?.discoverCharacteristics(nil, for: service)
            }
        }
    }

    func characteristics(_ service: CBUUID, _ characteristic: CBUUID) -> [CBCharacteristic] {
        central.queue.sync {
            (peripheral?.services ?? [])
                .filter { $0.uuid == service }
                .flatMap { $0.characteristics ?? [] }
                .filter { $0.uuid == characteristic }
        }
    }

    func read(_ characteristic: CBCharacteristic, timeout: TimeInterval) throws -> Data {
        let data = try perform(.read(ObjectIdentifier(characteristic)), timeout: timeout) {
            self.peripheral?.readValue(for: characteristic)
        }
        guard let data else { throw BleError.missing("characteristic value") }
        return data
    }

    func readDescriptor(_ characteristic: CBCharacteristic, _ uuid: CBUUID, timeout: TimeInterval) throws -> Data {
        if central.queue.sync(execute: { characteristic.descriptors }) == nil {
            try perform(.descriptors(ObjectIdentifier(characteristic)), timeout: timeout) {
                self.peripheral?.discoverDescriptors(for: characteristic)
            }
        }
        let found = central.queue.sync { characteristic.descriptors?.first { $0.uuid == uuid } }
        guard let descriptor = found else { throw BleError.missing("descriptor \(uuid)") }
        let data = try perform(.read(ObjectIdentifier(descriptor)), timeout: timeout) {
            self.peripheral?.readValue(for: descriptor)
        }
        guard let data else { throw BleError.missing("descriptor value") }
        return data
    }

    func subscribe(_ characteristic: CBCharacteristic, timeout: TimeInterval) throws {
        try perform(.subscribe(ObjectIdentifier(characteristic)), timeout: timeout) {
            self.peripheral?.setNotifyValue(true, for: characteristic)
        }
    }

    /// Waits until iOS has room for another packet and hands it over.
    func writeWithoutResponse(_ data: Data, _ characteristic: CBCharacteristic, timeout: TimeInterval) throws {
        do {
            try perform(.write, timeout: timeout) {
                self.waitingWrite = (data, characteristic)
                // Before the first write iOS may report "not ready" without
                // ever announcing the opposite.
                if !self.didWrite || self.peripheral?.canSendWriteWithoutResponse == true { self.flushWrite() }
            }
        } catch {
            central.queue.async { self.waitingWrite = nil }
            throw error
        }
    }

    /// From here on the end of the connection is reported through `onLost`.
    func finishSetup() throws {
        condition.lock()
        defer { condition.unlock() }
        if let end { throw end }
        isSetUp = true
    }

    func close() {
        condition.lock()
        if end == nil { end = BleError.closed }
        isSetUp = false
        condition.broadcast()
        condition.unlock()
        central.queue.async { [central] in central.close(self) }
    }

    @discardableResult
    private func perform(_ operation: Operation, timeout: TimeInterval, start: @escaping () -> Void) throws -> Data? {
        condition.lock()
        defer {
            pending = nil
            condition.unlock()
        }
        if let end { throw end }
        pending = operation
        result = nil
        central.queue.async(execute: start)
        let deadline = Date(timeIntervalSinceNow: timeout)
        while result == nil && end == nil {
            if !condition.wait(until: deadline) && result == nil && end == nil {
                throw BleError.timeout("\(operation)")
            }
        }
        if let result { return try result.get() }
        throw end ?? BleError.closed
    }

    /// - Returns: false if nobody waits for this operation.
    @discardableResult
    private func complete(_ operation: Operation, _ outcome: Result<Data?, Error>) -> Bool {
        condition.lock()
        defer { condition.unlock() }
        guard pending == operation, result == nil else { return false }
        result = outcome
        condition.broadcast()
        return true
    }

    private func complete(_ operation: Operation, _ error: Error?) {
        complete(operation, error.map { .failure($0) } ?? .success(nil))
    }

    private func flushWrite() {
        guard let (data, characteristic) = waitingWrite else { return }
        waitingWrite = nil
        didWrite = true
        peripheral?.writeValue(data, for: characteristic, type: .withoutResponse)
        complete(.write, .success(nil))
    }

    // MARK: Events of the central, on its queue

    func attach(_ peripheral: CBPeripheral) {
        self.peripheral = peripheral
        peripheral.delegate = self
    }

    func didConnect() { complete(.connect, .success(nil)) }

    func didFail(_ error: Error) {
        condition.lock()
        let first = end == nil
        if first { end = error }
        let report = first && isSetUp
        condition.broadcast()
        condition.unlock()
        if report { onLost(error) }
    }

    func didDisconnect(_ error: Error?) {
        condition.lock()
        // A cancelled earlier attempt can report its end late and without an
        // error, while this one is still waiting to connect.
        let stale = error == nil && pending == .connect && result == nil
        condition.unlock()
        if !stale { didFail(BleError.disconnected(error)) }
    }

    // MARK: CBPeripheralDelegate

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        complete(.services, error)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        complete(.characteristics(ObjectIdentifier(service)), error)
    }

    func peripheral(
        _ peripheral: CBPeripheral, didDiscoverDescriptorsFor characteristic: CBCharacteristic, error: Error?
    ) {
        complete(.descriptors(ObjectIdentifier(characteristic)), error)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        // iOS reports answers and notifications the same way. If a notification
        // arrives while a read is pending it carries the current value as well.
        let operation = Operation.read(ObjectIdentifier(characteristic))
        if let error {
            complete(operation, .failure(error))
        } else if let data = characteristic.value, !complete(operation, .success(data)) {
            onNotification(characteristic, data)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor descriptor: CBDescriptor, error: Error?) {
        complete(
            .read(ObjectIdentifier(descriptor)), error.map { .failure($0) } ?? .success(descriptor.value as? Data)
        )
    }

    func peripheral(
        _ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?
    ) {
        complete(.subscribe(ObjectIdentifier(characteristic)), error)
    }

    func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) { flushWrite() }

    func peripheral(_ peripheral: CBPeripheral, didModifyServices invalidatedServices: [CBService]) {
        if !invalidatedServices.isEmpty { didFail(BleError.servicesChanged) }
    }
}
