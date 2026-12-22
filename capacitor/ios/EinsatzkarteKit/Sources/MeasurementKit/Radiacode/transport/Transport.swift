/// Common transport abstraction for radiacode protocol I/O.
///
/// Implementations: ``BluetoothTransport`` (production), `FakeTransport`
/// (tests). Allows ``RadiaCode`` to be unit-tested without a real BLE stack.
public protocol Transport: AnyObject {
    /// Send `req` (a fully framed radiacode request including the `<I>` length
    /// prefix) and synchronously wait for the matching response. Returns the
    /// response body as a ``BytesBuffer`` positioned at offset 0 of the body
    /// (the 4-byte length prefix has already been consumed by the transport).
    ///
    /// Concurrency: implementations MUST serialize concurrent calls so that
    /// one caller's response cannot be intercepted by another.
    ///
    /// - Throws: ``ConnectionClosed`` if the transport was closed or lost the
    ///   connection, ``TransportTimeout`` if no complete response arrived
    ///   within `timeoutMs`.
    func execute(_ req: [UInt8], timeoutMs: Int64) throws -> BytesBuffer

    /// Disconnects and releases resources. Idempotent.
    func close()
}
