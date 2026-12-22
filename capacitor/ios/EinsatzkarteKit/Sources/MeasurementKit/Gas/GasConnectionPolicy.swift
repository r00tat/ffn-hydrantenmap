import Foundation

/// Decides for the gas detector service when to retry, when to give up and
/// whether it needs the location. Counterpart of `GasConnectionPolicy.kt`; iOS
/// has no wake lock, so that part is missing here.
public struct GasConnectionPolicy {
    public static let firstConnectTimeoutMs: Int64 = 5 * 60_000
    private static let backoffMs: [Int64] = [1_500, 5_000, 15_000, 30_000]

    private let nowMs: () -> Int64
    /// Whether the current device has delivered a reading since ``connecting()``.
    private var everConnected = false
    private var startedAt: Int64 = 0
    private var attempt = 0

    public var isRecording = false

    /// - Parameter nowMs: A clock that is never set back.
    public init(nowMs: @escaping () -> Int64 = Self.uptimeMs) { self.nowMs = nowMs }

    /// Keeps counting while the phone sleeps.
    public static func uptimeMs() -> Int64 { Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1_000_000) }

    public var needsLocation: Bool { isRecording }

    /// A device that has worked before has the licence, so it is worth a retry.
    public var retriesWithoutChannels: Bool { everConnected }

    public mutating func connecting() {
        everConnected = false
        attempt = 0
        startedAt = nowMs()
    }

    public mutating func connected() {
        everConnected = true
        attempt = 0
    }

    /// Delay until the next attempt, `nil` to give up.
    public mutating func lost() -> Int64? {
        // Typically auto-connect without the device nearby.
        if !everConnected && !isRecording && nowMs() - startedAt >= Self.firstConnectTimeoutMs { return nil }
        defer { attempt += 1 }
        return Self.backoffMs[min(attempt, Self.backoffMs.count - 1)]
    }
}
