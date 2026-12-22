/// BLE I/O abstraction for ``BluetoothTransport``. Separates the platform's
/// GATT handling from the protocol layer (reassembly and synchronisation), so
/// the protocol logic can be unit-tested without a Bluetooth stack.
///
/// Lifecycle:
///  1. ``connect(notificationListener:connectionLostListener:connectTimeoutMs:)``
///     blocks until the connection is up and notifications are subscribed, or
///     throws ``DeviceNotFound`` on error or timeout. After a successful
///     connect the implementation delivers incoming notifications through
///     `notificationListener` (in order) and the loss of the connection
///     through `connectionLostListener`. Both may be called on any thread,
///     but not on the one that blocks in `connect`/`write`.
///  2. ``write(_:)`` writes one chunk to the write characteristic. No chunking
///     here: the caller already passes chunks that fit the MTU.
///  3. ``close()`` disconnects and releases resources; a `write` that is
///     currently blocked must fail with ``ConnectionClosed``.
public protocol BleIo: AnyObject {
    func connect(
        notificationListener: @escaping ([UInt8]) -> Void,
        connectionLostListener: @escaping () -> Void,
        connectTimeoutMs: Int64
    ) throws

    func write(_ bytes: [UInt8]) throws

    func close()
}
