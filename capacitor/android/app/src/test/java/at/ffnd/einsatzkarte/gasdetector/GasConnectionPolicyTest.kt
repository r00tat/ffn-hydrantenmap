package at.ffnd.einsatzkarte.gasdetector

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GasConnectionPolicyTest {
    private var now = 1_000L
    private val policy = GasConnectionPolicy { now }.apply { connecting() }

    private fun waitForTimeout() {
        now += GasConnectionPolicy.FIRST_CONNECT_TIMEOUT_MS
    }

    @Test
    fun searchingNeedsNeitherWakeLockNorLocation() {
        assertFalse(policy.needsWakeLock)
        assertFalse(policy.needsLocation)
        policy.connected()
        policy.lost()
        assertFalse(policy.needsWakeLock)
    }

    @Test
    fun aConnectionAloneNeedsNoLocation() {
        policy.connected()
        assertTrue(policy.needsWakeLock)
        assertFalse(policy.needsLocation)
    }

    @Test
    fun aRecordingKeepsBothThroughALostLink() {
        policy.connected()
        policy.recording(true)
        policy.lost()
        assertTrue(policy.needsWakeLock)
        assertTrue(policy.needsLocation)
        policy.recording(false)
        assertFalse(policy.needsWakeLock)
        assertFalse(policy.needsLocation)
    }

    @Test
    fun stoppingReleasesEverything() {
        policy.connected()
        policy.recording(true)
        policy.stopped()
        assertFalse(policy.needsWakeLock)
        assertFalse(policy.needsLocation)
    }

    @Test
    fun retriesWithGrowingDelaysThatRestartAfterAConnection() {
        assertEquals(listOf(1_500L, 5_000L, 15_000L, 30_000L, 30_000L), List(5) { policy.lost() })
        policy.connected()
        assertEquals(1_500L, policy.lost())
    }

    @Test
    fun givesUpWithoutAFirstConnection() {
        now += GasConnectionPolicy.FIRST_CONNECT_TIMEOUT_MS - 1
        assertNotNull(policy.lost())
        now += 1
        assertNull(policy.lost())
        policy.connecting()
        assertNotNull(policy.lost())
    }

    @Test
    fun neverGivesUpOnADeviceThatHasWorked() {
        policy.connected()
        waitForTimeout()
        assertNotNull(policy.lost())
        waitForTimeout()
        assertNotNull(policy.lost())
    }

    @Test
    fun missingChannelsAreFinalOnlyBeforeTheFirstConnection() {
        assertFalse(policy.retriesWithoutChannels())
        policy.connected()
        policy.lost()
        assertTrue(policy.retriesWithoutChannels())
        policy.connecting()
        assertFalse(policy.retriesWithoutChannels())
    }
}
