package at.ffnd.einsatzkarte.watch

import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.PointsReply
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Hands the recorded points over to the phone. One instance per process. */
class TrackUpload(
    private val files: TrackFiles,
    /** Returns `null` if the phone cannot be reached. */
    private val send: suspend (PointsBatch) -> PointsReply?,
) {
    // The service and the open app both upload.
    private val mutex = Mutex()

    /** @param activeId track that is still recorded and therefore stays */
    suspend fun run(activeId: () -> String?): Unit = mutex.withLock {
        for (id in files.ids()) {
            while (true) {
                val batch = files.nextBatch(id) ?: break
                val reply = send(batch) ?: return
                files.acknowledge(id, reply.next)
                // No progress: the phone cannot take points now, e.g. signed out.
                if (reply.error != null || reply.next == batch.from) return
            }
            if (id != activeId()) files.deleteIfSent(id)
        }
    }
}
