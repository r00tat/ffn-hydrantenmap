import Foundation

/// Port of `radiacode.transports.bluetooth.Bluetooth`: holds the GATT session,
/// sends requests in chunks and waits synchronously for the reassembled
/// response.
///
/// Concurrency: parallel ``execute(_:timeoutMs:)`` callers are serialized by an
/// outer lock that is held for the whole call (write and wait), so no second
/// caller can write before the first one has its response. The reassembler
/// state is reset for every call, so no state leaks between calls. The
/// notification listener uses a separate state lock and therefore never needs
/// the outer one.
///
/// Lifecycle:
///  - The initializer blocks until the connection is up (or throws ``DeviceNotFound``).
///  - `execute` sends one frame and waits for the response.
///  - ``close()`` disconnects; waiting `execute` callers get ``ConnectionClosed``.
///
/// After a disconnect the instance is dead, there is no auto reconnect.
public final class BluetoothTransport: Transport, @unchecked Sendable {
    private let io: BleIo
    private let maxChunk: Int
    private let defaultTimeoutMs: Int64

    /// Outer lock: serializes complete `execute` calls.
    private let executeLock = NSRecursiveLock()

    /// Guards everything below and signals a finished response, close or disconnect.
    private let state = NSCondition()
    private var closing = false
    private var connectionLost = false
    private var assembling: [UInt8]?
    private var remaining = 0
    private var currentResponse: [UInt8]?

    /// **Blocks the calling thread** until the GATT session is up. Must not be
    /// called on the main thread.
    public init(
        _ io: BleIo,
        maxChunk: Int = 18,
        defaultTimeoutMs: Int64 = 10_000,
        connectTimeoutMs: Int64 = 15_000
    ) throws {
        self.io = io
        self.maxChunk = max(1, maxChunk)
        self.defaultTimeoutMs = defaultTimeoutMs
        do {
            // Weak, because `io` keeps the listeners and is itself owned by this object.
            try io.connect(
                notificationListener: { [weak self] bytes in self?.handleNotification(bytes) },
                connectionLostListener: { [weak self] in self?.handleConnectionLost() },
                connectTimeoutMs: connectTimeoutMs
            )
        } catch {
            io.close()
            throw error
        }
    }

    public func execute(_ req: [UInt8], timeoutMs: Int64) throws -> BytesBuffer {
        executeLock.lock()
        defer { executeLock.unlock() }

        try prepareCall()

        var off = 0
        while off < req.count {
            let end = min(off + maxChunk, req.count)
            do {
                try io.write(Array(req[off..<end]))
            } catch let e as ConnectionClosed {
                throw e
            } catch {
                throw ConnectionClosed("write failed", error)
            }
            off = end
        }

        return BytesBuffer(try awaitResponse(timeoutMs: timeoutMs))
    }

    /// Uses the per-instance default timeout given to the initializer.
    public func execute(_ req: [UInt8]) throws -> BytesBuffer {
        try execute(req, timeoutMs: defaultTimeoutMs)
    }

    public func close() {
        state.lock()
        if closing {
            state.unlock()
            return
        }
        closing = true
        state.broadcast()
        state.unlock()
        io.close()
    }

    /// Resets the reassembler, so that a late notification of a previous call
    /// is not mistaken for the response of this one.
    private func prepareCall() throws {
        state.lock()
        defer { state.unlock() }
        if closing { throw ConnectionClosed("Transport is closing") }
        if connectionLost { throw ConnectionClosed("Connection lost") }
        assembling = nil
        remaining = 0
        currentResponse = nil
    }

    private func awaitResponse(timeoutMs: Int64) throws -> [UInt8] {
        // The deadline is monotonic; `Date` only bounds the single wait, so a
        // clock correction cannot cause an early timeout.
        let start = DispatchTime.now().uptimeNanoseconds
        let timeout = Double(timeoutMs) / 1_000

        state.lock()
        defer { state.unlock() }
        while currentResponse == nil && !closing && !connectionLost {
            let elapsed = Double(DispatchTime.now().uptimeNanoseconds &- start) / 1e9
            let rem = timeout - elapsed
            if rem <= 0 { throw TransportTimeout("Response timeout after \(timeoutMs)ms") }
            _ = state.wait(until: Date(timeIntervalSinceNow: rem))
        }
        if closing { throw ConnectionClosed("Closed while waiting for response") }
        guard !connectionLost, let response = currentResponse else {
            throw ConnectionClosed("Disconnected while waiting for response")
        }
        currentResponse = nil
        return response
    }

    private func handleNotification(_ bytes: [UInt8]) {
        state.lock()
        defer { state.unlock() }

        if assembling == nil {
            guard bytes.count >= 4 else { return }
            let declared = Int(Int32(bitPattern: u32(bytes, 0)))
            guard declared > 0 else { return }
            // Grows with the received data instead of allocating `declared`
            // bytes: a corrupt prefix may claim up to 2 GB.
            assembling = []
            remaining = declared
            append(bytes.dropFirst(4))
        } else {
            append(bytes[...])
        }

        if remaining == 0, let done = assembling {
            currentResponse = done
            assembling = nil
            state.broadcast()
        }
    }

    /// Appends to the running frame, cut off at the declared length.
    private func append(_ chunk: ArraySlice<UInt8>) {
        let part = chunk.prefix(remaining)
        assembling?.append(contentsOf: part)
        remaining -= part.count
    }

    private func handleConnectionLost() {
        state.lock()
        defer { state.unlock() }
        if connectionLost { return }
        connectionLost = true
        state.broadcast()
    }
}
