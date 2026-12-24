package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class WatchTrackStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private val store by lazy { WatchTrackStore(folder.root) }
    private val now = 1_800_000_000_000L

    private fun send(from: Int, vararg lats: Double, track: String = "t") =
        store.append(PointsBatch(track, "fc", 0L, from, lats.map { TrackPoint(it, 16.8) }), now)

    @Test
    fun `continues a track across batches`() {
        val first = send(0, 1.0, 2.0)
        assertTrue(first.isNew)
        assertEquals(2, first.next)
        val second = send(2, 3.0)
        assertFalse(second.isNew)
        assertEquals(listOf(1.0, 2.0, 3.0), second.points.map { it.lat })
        assertEquals(3, second.next)
    }

    @Test
    fun `a batch sent twice adds nothing`() {
        send(0, 1.0, 2.0)
        val again = send(0, 1.0, 2.0)
        assertTrue(again.points.isEmpty())
        assertEquals(2, again.next)
        assertEquals(listOf(1.0, 2.0, 3.0), send(0, 1.0, 2.0, 3.0).points.map { it.lat })
    }

    @Test
    fun `asks for the missing points after a gap`() {
        val result = send(5, 9.0)
        assertTrue(result.points.isEmpty())
        assertEquals(0, result.next)
    }

    @Test
    fun `keeps tracks apart and removes old ones`() {
        send(0, 1.0, track = "old")
        folder.root.resolve("old.csv").setLastModified(now - 15 * 24 * 60 * 60 * 1000L)
        send(0, 2.0, track = "new")
        assertFalse(folder.root.resolve("old.csv").exists())
        assertTrue(folder.root.resolve("new.csv").exists())
    }
}
