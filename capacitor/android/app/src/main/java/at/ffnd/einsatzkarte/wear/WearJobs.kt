package at.ffnd.einsatzkarte.wear

import at.ffnd.einsatzkarte.wearlink.WearReply

/**
 * Requests of the watch that take longer than one message may. The watch
 * repeats its request until the answer is there; each id runs only once.
 */
class WearJobs(private val capacity: Int = 20) {
    private class Job(var reply: WearReply? = null, val waiting: MutableList<(WearReply) -> Unit> = mutableListOf())

    private val jobs = LinkedHashMap<String, Job>()

    /**
     * Calls [start] for an unknown [id], otherwise only waits for its result.
     * @return stops the waiting; [onReply] is then not called any more
     */
    fun run(id: String, start: (done: (WearReply) -> Unit) -> Unit, onReply: (WearReply) -> Unit): () -> Unit {
        val known = synchronized(this) {
            val job = jobs[id]
            if (job == null) {
                // The oldest finished one; a running one still needs its entry.
                if (jobs.size >= capacity) {
                    jobs.entries.firstOrNull { it.value.reply != null }?.key?.let(jobs::remove)
                }
                jobs[id] = Job().apply { waiting += onReply }
            } else if (job.reply == null) {
                job.waiting += onReply
            }
            job
        }
        if (known == null) start { finish(id, it) }
        known?.reply?.let(onReply)
        return { synchronized(this) { jobs[id]?.waiting?.remove(onReply) } }
    }

    private fun finish(id: String, reply: WearReply) {
        val waiting = synchronized(this) {
            val job = jobs[id]
            if (job == null || job.reply != null) return
            job.reply = reply
            // A failed attempt may be repeated with the same id.
            if (reply.status == WearReply.Status.FAILED) jobs.remove(id)
            job.waiting.toList().also { job.waiting.clear() }
        }
        waiting.forEach { it(reply) }
    }
}
