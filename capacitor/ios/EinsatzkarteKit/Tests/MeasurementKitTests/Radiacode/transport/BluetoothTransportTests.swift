import Foundation
import XCTest
@testable import MeasurementKit

final class BluetoothTransportTests: XCTestCase {
    /// Builds a frame `[len_le32 | payload]` for injectNotification.
    private func frame(_ payload: [UInt8]) -> [UInt8] { u32le(payload.count) + payload }

    private func makeTransport(
        _ io: FakeBleIo,
        defaultTimeoutMs: Int64 = 1_000,
        connectTimeoutMs: Int64 = 500
    ) throws -> BluetoothTransport {
        try BluetoothTransport(
            io, maxChunk: 18, defaultTimeoutMs: defaultTimeoutMs, connectTimeoutMs: connectTimeoutMs
        )
    }

    /// Runs one call on its own thread; `join` waits for its result.
    private final class Call: @unchecked Sendable {
        private let done = DispatchSemaphore(value: 0)
        private var result: Result<[UInt8], Error>?

        init(_ body: @escaping () throws -> BytesBuffer) {
            Thread.detachNewThread {
                self.result = Result { try body().remaining() }
                self.done.signal()
            }
        }

        func join(_ seconds: Double = 1) -> Result<[UInt8], Error>? {
            done.wait(timeout: .now() + seconds) == .success ? result : nil
        }
    }

    private func sleepMs(_ ms: Double) { Thread.sleep(forTimeInterval: ms / 1_000) }

    private func waitUntil(_ condition: () -> Bool) {
        let deadline = Date(timeIntervalSinceNow: 1)
        while !condition() && Date() < deadline { sleepMs(5) }
    }

    private func assertConnectionClosed(
        _ result: Result<[UInt8], Error>?, file: StaticString = #filePath, line: UInt = #line
    ) {
        guard case .failure(let error)? = result else {
            return XCTFail("expected a failure, got \(String(describing: result))", file: file, line: line)
        }
        XCTAssertTrue(error is ConnectionClosed, "\(error)", file: file, line: line)
    }

    func test_connect_succeeds_and_registers_listeners() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        // The listener registration itself is covered by the response tests below.
        transport.close()
        XCTAssertTrue(io.isClosed)
    }

    func test_connect_timeout_throws_DeviceNotFound() throws {
        let io = FakeBleIo()
        io.blockConnect = true
        assertThrows("DeviceNotFound") { _ = try makeTransport(io, connectTimeoutMs: 100) }
    }

    // A 40-byte frame is written as 18 + 18 + 4.
    func test_execute_splits_request_into_MTU_sized_chunks() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let req = (0..<40).map { UInt8($0) }

        let call = Call { try transport.execute(req, timeoutMs: 1_000) }
        sleepMs(50)
        io.injectNotification(frame(bytes(0x01)))
        XCTAssertNotNil(call.join())

        XCTAssertEqual(3, io.writtenChunks.count)
        XCTAssertEqual([18, 18, 4], io.writtenChunks.map(\.count))
        XCTAssertEqual(req, io.writtenChunks.flatMap { $0 })

        transport.close()
    }

    func test_execute_returns_BytesBuffer_of_payload_without_length_prefix() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let payload = bytes(0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80)
        let call = Call { try transport.execute(bytes(0x01, 0x02)) }
        sleepMs(20)
        io.injectNotification(frame(payload))

        XCTAssertEqual(payload, try call.join()?.get())
        transport.close()
    }

    func test_execute_reassembles_multi_chunk_response() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let payload = (1...30).map { UInt8($0) }
        let full = frame(payload) // 4 + 30 = 34 bytes

        let call = Call { try transport.execute(bytes(0x01)) }
        sleepMs(20)
        io.injectNotification(Array(full[0..<16]))
        io.injectNotification(Array(full[16..<28]))
        io.injectNotification(Array(full[28..<34]))

        XCTAssertEqual(payload, try call.join()?.get())
        transport.close()
    }

    func test_execute_throws_TransportTimeout_when_no_response_arrives() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        assertThrows("TransportTimeout") { _ = try transport.execute(bytes(0x01), timeoutMs: 100) }
        transport.close()
    }

    func test_close_while_execute_is_waiting_throws_ConnectionClosed() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let call = Call { try transport.execute(bytes(0x01), timeoutMs: 5_000) }
        sleepMs(50)
        transport.close()
        assertConnectionClosed(call.join())
    }

    func test_execute_after_close_throws_ConnectionClosed() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        transport.close()
        assertThrows("ConnectionClosed") { _ = try transport.execute(bytes(0x01), timeoutMs: 100) }
    }

    func test_disconnect_during_execute_throws_ConnectionClosed() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let call = Call { try transport.execute(bytes(0x01), timeoutMs: 5_000) }
        sleepMs(50)
        io.simulateDisconnect()
        assertConnectionClosed(call.join())
    }

    func test_concurrent_execute_calls_are_serialized() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)

        let callA = Call { try transport.execute(bytes(0xAA), timeoutMs: 2_000) }
        let callB = Call { try transport.execute(bytes(0xBB), timeoutMs: 2_000) }

        // Exactly one write arrives: one execute holds the lock. The extra pause
        // gives the other one the chance to break the rule.
        waitUntil { io.writtenChunks.count >= 1 }
        sleepMs(20)
        XCTAssertEqual(1, io.writtenChunks.count)
        io.injectNotification(frame(bytes(0x11)))

        // Now the second caller must run.
        waitUntil { io.writtenChunks.count >= 2 }
        XCTAssertEqual(2, io.writtenChunks.count)
        io.injectNotification(frame(bytes(0x22)))

        let resultA = try callA.join(2)?.get()
        let resultB = try callB.join(2)?.get()

        // The order is not deterministic, but the first notification belongs to
        // the caller that wrote first.
        if io.writtenChunks.first == bytes(0xAA) {
            XCTAssertEqual(bytes(0x11), resultA)
            XCTAssertEqual(bytes(0x22), resultB)
            XCTAssertEqual(bytes(0xBB), io.writtenChunks.last)
        } else {
            XCTAssertEqual(bytes(0xBB), io.writtenChunks.first)
            XCTAssertEqual(bytes(0x11), resultB)
            XCTAssertEqual(bytes(0x22), resultA)
            XCTAssertEqual(bytes(0xAA), io.writtenChunks.last)
        }

        transport.close()
    }

    func test_reassembler_is_reset_between_execute_calls() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)

        let callA = Call { try transport.execute(bytes(0x01)) }
        sleepMs(20)
        io.injectNotification(frame(bytes(0xAA)))
        XCTAssertEqual(bytes(0xAA), try callA.join()?.get())

        // Late "ghost" notification between the calls must be dropped.
        io.injectNotification(frame(bytes(0xCC)))

        let callB = Call { try transport.execute(bytes(0x02)) }
        sleepMs(20)
        io.injectNotification(frame(bytes(0xBB)))
        XCTAssertEqual(bytes(0xBB), try callB.join()?.get())
        transport.close()
    }

    func test_notification_shorter_than_4_bytes_is_ignored_as_first_chunk() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let call = Call { try transport.execute(bytes(0x01), timeoutMs: 500) }
        sleepMs(20)
        io.injectNotification(bytes(0x00, 0x00))
        io.injectNotification(frame(bytes(0x42)))
        XCTAssertEqual(bytes(0x42), try call.join()?.get())
        transport.close()
    }

    func test_notification_with_non_positive_declared_length_is_ignored() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let call = Call { try transport.execute(bytes(0x01), timeoutMs: 500) }
        sleepMs(20)
        io.injectNotification(u32le(-1) + zeros(4))
        io.injectNotification(u32le(0))
        io.injectNotification(frame(bytes(0x77)))
        XCTAssertEqual(bytes(0x77), try call.join()?.get())
        transport.close()
    }

    func test_notification_with_surplus_bytes_is_truncated_to_declared_length() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let payload = bytes(0x01, 0x02, 0x03)
        let call = Call { try transport.execute(bytes(0x01)) }
        sleepMs(20)
        io.injectNotification(frame(payload) + bytes(0xFF, 0xFF, 0xFF, 0xFF, 0xFF))
        XCTAssertEqual(payload, try call.join()?.get())
        transport.close()
    }

    func test_execute_uses_defaultTimeoutMs_when_not_given() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io, defaultTimeoutMs: 100)
        assertThrows("TransportTimeout", messageContains: "100ms") { _ = try transport.execute(bytes(0x01)) }
        transport.close()
    }

    // Same as Python, where `range(0, 0, 18)` does not iterate.
    func test_execute_with_empty_request_writes_nothing_but_still_waits_for_response() throws {
        let io = FakeBleIo()
        let transport = try makeTransport(io)
        let call = Call { try transport.execute([]) }
        sleepMs(50)
        XCTAssertEqual(0, io.writtenChunks.count)
        io.injectNotification(frame(bytes(0x55)))
        XCTAssertEqual(bytes(0x55), try call.join()?.get())
        transport.close()
    }
}
