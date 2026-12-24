package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.PointsReply
import at.ffnd.einsatzkarte.wearlink.TrackPoint
import at.ffnd.einsatzkarte.wearlink.WearError
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class TrackFilesTest {
    @get:Rule val folder = TemporaryFolder()

    private val files by lazy { TrackFiles(folder.root) }

    private fun record(count: Int, id: String = "t") {
        files.create(id, "fc1", 42L)
        repeat(count) { files.add(id, TrackPoint(it.toDouble(), 16.8)) }
    }

    /** Behaves like the store on the phone. */
    private class Phone {
        val points = mutableListOf<TrackPoint>()
        fun receive(batch: PointsBatch): PointsReply {
            if (batch.from <= points.size) points += batch.points.drop(points.size - batch.from)
            return PointsReply(points.size)
        }
    }

    @Test
    fun `sends a long track in batches and deletes it afterwards`() = runBlocking {
        record(TrackFiles.BATCH_SIZE + 50)
        val phone = Phone()
        val sizes = mutableListOf<Int>()
        TrackUpload(files) { sizes += it.points.size; phone.receive(it) }.run { null }
        assertEquals(listOf(TrackFiles.BATCH_SIZE, 50), sizes)
        assertEquals(TrackFiles.BATCH_SIZE + 50, phone.points.size)
        assertTrue(files.ids().isEmpty())
    }

    @Test
    fun `keeps the points while the phone is away or refuses`() = runBlocking {
        record(3)
        TrackUpload(files) { null }.run { null }
        assertEquals(3, files.pending())
        TrackUpload(files) { PointsReply(it.from, WearError.NOT_SIGNED_IN) }.run { null }
        assertEquals(3, files.pending())
    }

    @Test
    fun `keeps a track that is still recorded`() = runBlocking {
        record(2)
        val phone = Phone()
        val upload = TrackUpload(files) { phone.receive(it) }
        upload.run { "t" }
        assertEquals(listOf("t"), files.ids())
        files.add("t", TrackPoint(9.0, 16.8))
        upload.run { null }
        assertEquals(listOf(0.0, 1.0, 9.0), phone.points.map { it.lat })
    }

    @Test
    fun `starts over when the phone lost its data`() = runBlocking {
        record(2)
        TrackUpload(files, Phone()::receive).run { "t" }
        files.add("t", TrackPoint(9.0, 16.8))
        val reinstalled = Phone()
        TrackUpload(files, reinstalled::receive).run { "t" }
        assertEquals(listOf(0.0, 1.0, 9.0), reinstalled.points.map { it.lat })
    }

    @Test
    fun `ignores a point that was cut off`() {
        record(1)
        folder.root.resolve("t.csv").appendText("47.9")
        assertEquals(1, files.pending())
        val batch = files.nextBatch("t")!!
        assertEquals("fc1", batch.firecallId)
        assertEquals(42L, batch.startedAt)
        assertEquals(1, batch.points.size)
        assertNull(files.nextBatch("other"))
    }
}
