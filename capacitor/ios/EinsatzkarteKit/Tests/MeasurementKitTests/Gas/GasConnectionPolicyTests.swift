import XCTest
@testable import MeasurementKit

/// Same cases as `GasConnectionPolicyTest.kt`, without the wake lock.
final class GasConnectionPolicyTests: XCTestCase {
    private var now: Int64 = 1_000
    private lazy var policy: GasConnectionPolicy = {
        var policy = GasConnectionPolicy { [unowned self] in self.now }
        policy.connecting()
        return policy
    }()

    func testOnlyARecordingNeedsTheLocation() {
        XCTAssertFalse(policy.needsLocation)
        policy.connected()
        XCTAssertFalse(policy.needsLocation)
        policy.isRecording = true
        _ = policy.lost()
        XCTAssertTrue(policy.needsLocation)
        policy.isRecording = false
        XCTAssertFalse(policy.needsLocation)
    }

    func testRetriesWithGrowingDelaysThatRestartAfterAConnection() {
        XCTAssertEqual([1_500, 5_000, 15_000, 30_000, 30_000], (0..<5).map { _ in policy.lost() })
        policy.connected()
        XCTAssertEqual(1_500, policy.lost())
    }

    func testGivesUpWithoutAFirstConnection() {
        _ = policy
        now += GasConnectionPolicy.firstConnectTimeoutMs - 1
        XCTAssertNotNil(policy.lost())
        now += 1
        XCTAssertNil(policy.lost())
        policy.connecting()
        XCTAssertNotNil(policy.lost())
    }

    func testNeverGivesUpWhileRecording() {
        policy.isRecording = true
        now += GasConnectionPolicy.firstConnectTimeoutMs
        XCTAssertNotNil(policy.lost())
    }

    func testNeverGivesUpOnADeviceThatHasWorked() {
        policy.connected()
        now += GasConnectionPolicy.firstConnectTimeoutMs
        XCTAssertNotNil(policy.lost())
        now += GasConnectionPolicy.firstConnectTimeoutMs
        XCTAssertNotNil(policy.lost())
    }

    func testAFailedPairingIsFinalForANewOrForgottenDevice() {
        XCTAssertTrue(policy.givesUpAfterPairingFailure(pairingRemoved: false, pairedBefore: false))
        policy.connected()
        XCTAssertTrue(policy.givesUpAfterPairingFailure(pairingRemoved: true, pairedBefore: true))
    }

    func testAPairedDeviceMayFailTwiceInARow() {
        func fails() -> Bool { policy.givesUpAfterPairingFailure(pairingRemoved: false, pairedBefore: true) }
        XCTAssertFalse(fails())
        XCTAssertFalse(fails())
        policy.connected()
        XCTAssertFalse(fails())
        XCTAssertFalse(fails())
        XCTAssertTrue(fails())
    }

    func testMissingChannelsAreFinalOnlyBeforeTheFirstConnection() {
        XCTAssertFalse(policy.retriesWithoutChannels)
        policy.connected()
        _ = policy.lost()
        XCTAssertTrue(policy.retriesWithoutChannels)
        policy.connecting()
        XCTAssertFalse(policy.retriesWithoutChannels)
    }
}
