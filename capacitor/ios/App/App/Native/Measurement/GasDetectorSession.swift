import CoreBluetooth
import MeasurementKit
import os

/// The device refused access. Whether that is final is up to the service.
struct PairingFailed: Error {
    let cause: Error
}

/// Most likely the Open GATT licence is missing.
struct NoGasChannels: Error {}

/// Reads all channels of a connected detector and keeps them current.
/// `start()` and `refreshSilentChannels()` run on `worker`, notifications arrive
/// on the Bluetooth queue; `lock` guards what both touch.
final class GasDetectorSession {
    private final class Channel {
        let valueChar: CBCharacteristic
        var stateChar: CBCharacteristic?
        var current: GasChannelState

        init(_ valueChar: CBCharacteristic, _ info: GasProtocol.ChannelInfo) {
            self.valueChar = valueChar
            current = GasChannelState(info)
        }
    }

    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "GasDetector")
    private static let connectTimeout: TimeInterval = 20
    private static let operationTimeout: TimeInterval = 10
    /// The detector shows the code for about 30 s.
    private static let pairingTimeout: TimeInterval = 45
    private static let refreshAfterMs: Int64 = 5_000

    private let worker: DispatchQueue
    private let pairedBefore: Bool
    private let onReading: (GasReading) -> Void
    private let onLost: (Error) -> Void
    private var link: BlePeripheral!
    /// Set after the first value could be read. Worker only.
    private var hasAccess = false
    /// Set once all channels are read. The first values may be readable without
    /// pairing, so only then the user has certainly entered the code. Worker only.
    private var isPaired = false

    private let lock = NSLock()
    /// In the order the device reports them.
    private var channels: [Channel] = []
    private var handlers: [ObjectIdentifier: (Data) throws -> Void] = [:]
    private var device = GasReading(timestampMs: 0, channels: [])
    /// Until all channels are read, a reading would look like missing gases.
    private var complete = false

    /// - Parameter pairedBefore: The device has delivered values to this app
    ///   before, so a lost connection is not taken for a refused pairing.
    init(
        central: BleCentral, identifier: UUID, worker: DispatchQueue, pairedBefore: Bool,
        onReading: @escaping (GasReading) -> Void, onLost: @escaping (Error) -> Void
    ) {
        self.worker = worker
        self.pairedBefore = pairedBefore
        self.onReading = onReading
        self.onLost = onLost
        link = BlePeripheral(
            identifier, central: central,
            onNotification: { [weak self] in self?.onChanged($0, $1) },
            onLost: onLost
        )
    }

    func start() throws {
        try link.connect(timeout: Self.connectTimeout)
        try link.discover(
            [
                GasProtocol.measurementService, GasProtocol.deviceStateService,
                GasProtocol.batteryService, GasProtocol.deviceInfoService,
            ].map(CBUUID.init(string:)),
            timeout: Self.operationTimeout
        )

        let valueChars = characteristics(GasProtocol.measurementService, GasProtocol.channelValueChar)
        if valueChars.isEmpty { throw NoGasChannels() }
        try valueChars.forEach(addChannel)
        try characteristics(GasProtocol.measurementService, GasProtocol.channelStateChar).forEach(addState)
        try characteristics(GasProtocol.measurementService, GasProtocol.descriptorChangedChar).forEach(watchInfo)
        isPaired = true
        readDeviceValues()
        // Not earlier: until here a lost connection may mean a refused pairing.
        try link.finishSetup()
        lock.withLock { complete = true }
        emit()
    }

    func close() { link.close() }

    /// A silent channel is either unchanged or cut off. Reading it tells the
    /// difference and confirms the value.
    func refreshSilentChannels() throws {
        let now = WallClock.nowMs()
        let silent = lock.withLock { channels.filter { now - $0.current.data.updatedAt >= Self.refreshAfterMs } }
        for channel in silent {
            if let stateChar = channel.stateChar { try setState(channel, read(stateChar)) }
            try setValue(channel, read(channel.valueChar))
        }
        if !silent.isEmpty { emit() }
    }

    private func addChannel(_ char: CBCharacteristic) throws {
        let info = try GasProtocol.parseChannelInfo(readDescriptor(char, GasProtocol.channelInfoDescriptor))
        let channel = Channel(char, info)
        lock.withLock { channels.append(channel) }
        try subscribe(char) { [weak self] in try self?.setValue(channel, $0) }
        try setValue(channel, read(char))
    }

    private func addState(_ char: CBCharacteristic) throws {
        guard let channel = try channel(of: char) else { return }
        lock.withLock { channel.stateChar = char }
        try subscribe(char) { [weak self] in try self?.setState(channel, $0) }
        try setState(channel, read(char))
    }

    /// Gas and unit can change while running (PID gas, %LEL to Vol%).
    private func watchInfo(_ char: CBCharacteristic) throws {
        guard let channel = try channel(of: char) else { return }
        try subscribe(char) { [weak self] _ in
            guard let self else { return }
            // Until the new unit is known the number must not be shown.
            self.lock.withLock { channel.current.infoChanged() }
            self.worker.async {
                do {
                    try self.reloadChannel(channel)
                } catch {
                    self.onLost(error)
                }
            }
        }
    }

    private func reloadChannel(_ channel: Channel) throws {
        let info = try GasProtocol.parseChannelInfo(
            readDescriptor(channel.valueChar, GasProtocol.channelInfoDescriptor)
        )
        let value = try GasProtocol.parseValue(read(channel.valueChar))
        lock.withLock { channel.current.infoLoaded(info, value, nowMs: WallClock.nowMs()) }
        emit()
    }

    private func readDeviceValues() {
        optional(GasProtocol.deviceStateService, GasProtocol.deviceStateChar, notify: true) {
            $0.deviceState = try GasProtocol.parseFlags($1)
        }
        optional(GasProtocol.batteryService, GasProtocol.batteryLevelChar, notify: true) {
            guard let level = $1.first else { throw GasProtocol.TooShort() }
            $0.batteryPct = Int(level)
        }
        optional(GasProtocol.deviceInfoService, GasProtocol.modelNameChar, notify: false) { $0.model = Self.text($1) }
        optional(GasProtocol.deviceInfoService, GasProtocol.serialNumberChar, notify: false) {
            $0.serial = Self.text($1)
        }
    }

    private func optional(
        _ service: String, _ uuid: String, notify: Bool, _ update: @escaping (inout GasReading, Data) throws -> Void
    ) {
        guard let char = characteristics(service, uuid).first else { return }
        let apply: (Data) throws -> Void = { [weak self] data in
            guard let self else { return }
            try self.lock.withLock { try update(&self.device, data) }
        }
        do {
            try apply(read(char))
            if notify { try subscribe(char, apply) }
        } catch {
            Self.log.warning("optional value \(uuid) not available: \(error.localizedDescription)")
        }
    }

    private func channel(of char: CBCharacteristic) throws -> Channel? {
        let id = try GasProtocol.parseChannelId(readDescriptor(char, GasProtocol.channelIdDescriptor))
        return lock.withLock { channels.first { $0.current.data.id == id } }
    }

    private func onChanged(_ char: CBCharacteristic, _ data: Data) {
        guard let handler = lock.withLock({ handlers[ObjectIdentifier(char)] }) else { return }
        do {
            try handler(data)
        } catch {
            Self.log.warning("unreadable notification from \(char.uuid): \(error.localizedDescription)")
            return
        }
        emit()
    }

    private func setValue(_ channel: Channel, _ data: Data) throws {
        let value = try GasProtocol.parseValue(data)
        lock.withLock { channel.current.setValue(value, nowMs: WallClock.nowMs()) }
    }

    private func setState(_ channel: Channel, _ data: Data) throws {
        let state = try GasProtocol.parseFlags(data)
        lock.withLock { channel.current.setState(state) }
    }

    private func emit() {
        let reading: GasReading? = lock.withLock {
            guard complete else { return nil }
            var reading = device
            reading.timestampMs = WallClock.nowMs()
            reading.channels = channels.map(\.current.data)
            return reading
        }
        if let reading { onReading(reading) }
    }

    private static func text(_ data: Data) -> String {
        String(decoding: data, as: UTF8.self)
            .trimmingCharacters(in: CharacterSet(charactersIn: "\0"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // MARK: Access to the device

    private func characteristics(_ service: String, _ characteristic: String) -> [CBCharacteristic] {
        link.characteristics(CBUUID(string: service), CBUUID(string: characteristic))
    }

    private func read(_ char: CBCharacteristic) throws -> Data {
        try access { try link.read(char, timeout: $0) }
    }

    private func readDescriptor(_ char: CBCharacteristic, _ uuid: String) throws -> Data {
        try access { try link.readDescriptor(char, CBUUID(string: uuid), timeout: $0) }
    }

    private func subscribe(_ char: CBCharacteristic, _ handler: @escaping (Data) throws -> Void) throws {
        lock.withLock { handlers[ObjectIdentifier(char)] = handler }
        try access { try link.subscribe(char, timeout: $0) }
    }

    /// iOS has no pairing call. The first access to a protected value opens the
    /// system dialog with the number code and answers once the user has decided.
    private func access<T>(_ operation: (TimeInterval) throws -> T) throws -> T {
        do {
            let noDialog = isPaired || (pairedBefore && hasAccess)
            let value = try operation(noDialog ? Self.operationTimeout : Self.pairingTimeout)
            hasAccess = true
            return value
        } catch {
            throw BleError.isPairingError(error) || looksRefused(error) ? PairingFailed(cause: error) : error
        }
    }

    /// During the first pairing a detector may just drop the connection, or the
    /// dialog stays open unanswered.
    private func looksRefused(_ error: Error) -> Bool {
        guard !isPaired, !pairedBefore, let error = error as? BleError else { return false }
        switch error {
        case .timeout, .disconnected: return true
        default: return false
        }
    }
}
