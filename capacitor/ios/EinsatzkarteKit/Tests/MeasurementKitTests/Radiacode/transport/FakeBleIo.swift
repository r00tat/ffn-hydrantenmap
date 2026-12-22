import Foundation
@testable import MeasurementKit

/// In-memory test double for ``BleIo``. The tests inject notifications and
/// control the connection lifecycle directly.
final class FakeBleIo: BleIo, @unchecked Sendable {
    var blockConnect = false
    var failConnectWith: Error?

    private let lock = NSLock()
    private var chunks: [[UInt8]] = []
    private var closed = false
    private var notificationListener: (([UInt8]) -> Void)?
    private var connectionLostListener: (() -> Void)?

    var writtenChunks: [[UInt8]] { lock.withLock { chunks } }
    var isClosed: Bool { lock.withLock { closed } }

    func connect(
        notificationListener: @escaping ([UInt8]) -> Void,
        connectionLostListener: @escaping () -> Void,
        connectTimeoutMs: Int64
    ) throws {
        if let failConnectWith { throw failConnectWith }
        if blockConnect {
            Thread.sleep(forTimeInterval: Double(connectTimeoutMs) / 1_000)
            throw DeviceNotFound("Connect timeout (simulated)")
        }
        lock.withLock {
            self.notificationListener = notificationListener
            self.connectionLostListener = connectionLostListener
        }
    }

    func write(_ bytes: [UInt8]) throws {
        try lock.withLock {
            if closed { throw ConnectionClosed("Closed (simulated)") }
            chunks.append(bytes)
        }
    }

    func close() {
        lock.withLock {
            closed = true
            notificationListener = nil
            connectionLostListener = nil
        }
    }

    /// Pushes a notification to the transport.
    func injectNotification(_ bytes: [UInt8]) {
        lock.withLock { notificationListener }?(bytes)
    }

    /// Simulates a disconnect; the transport must abort waiting execute() calls.
    func simulateDisconnect() {
        lock.withLock { connectionLostListener }?()
    }
}
