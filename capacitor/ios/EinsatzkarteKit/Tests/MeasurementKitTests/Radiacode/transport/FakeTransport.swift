@testable import MeasurementKit

/// In-memory ``Transport`` for unit tests. Records every request and replies
/// with pre-enqueued response bodies (= what the wire delivers AFTER the 4-byte
/// length prefix is stripped by the real transport).
///
/// The first 4 bytes of each enqueued response body MUST be the echo of the
/// request header (`<HBB>` = cmd_u16, reserved=0, seq).
final class FakeTransport: Transport {
    struct NoResponseEnqueued: Error {
        let request: Int
    }

    private(set) var requests: [[UInt8]] = []
    private var responses: [[UInt8]] = []
    private(set) var closed = false

    /// Adds a complete response body verbatim (including the 4-byte echo header).
    func enqueueResponse(_ body: [UInt8]) { responses.append(body) }

    /// Builds a response body from `(cmd, seq, payload)` and enqueues it. `seq`
    /// must already have the 0x80 bit set, matching what RadiaCode.execute writes.
    func enqueueResponseFor(_ cmd: Int, _ seq: Int, payload: [UInt8] = []) {
        responses.append(bytes(cmd, cmd >> 8, 0, seq) + payload)
    }

    func execute(_ req: [UInt8], timeoutMs: Int64) throws -> BytesBuffer {
        requests.append(req)
        if responses.isEmpty { throw NoResponseEnqueued(request: requests.count) }
        return BytesBuffer(responses.removeFirst())
    }

    func close() { closed = true }
}
