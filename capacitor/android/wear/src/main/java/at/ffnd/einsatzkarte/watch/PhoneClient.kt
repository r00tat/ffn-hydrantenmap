package at.ffnd.einsatzkarte.watch

import android.content.Context
import android.util.Log
import at.ffnd.einsatzkarte.wearlink.PointsBatch
import at.ffnd.einsatzkarte.wearlink.PointsReply
import at.ffnd.einsatzkarte.wearlink.WearCommand
import at.ffnd.einsatzkarte.wearlink.WearPaths
import at.ffnd.einsatzkarte.wearlink.WearState
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

/** Requests to the phone app. All of them return `null` if it does not answer. */
class PhoneClient(context: Context) {
    private val messages = Wearable.getMessageClient(context)
    private val capabilities = Wearable.getCapabilityClient(context)

    suspend fun state(): WearState? = request(WearPaths.STATE, ByteArray(0))?.let(WearState::parse)

    suspend fun execute(command: WearCommand): WearState? =
        request(WearPaths.COMMAND, command.wire.toByteArray())?.let(WearState::parse)

    suspend fun send(batch: PointsBatch): PointsReply? =
        request(WearPaths.POINTS, batch.toBytes())?.let(PointsReply::parse)

    private suspend fun request(path: String, data: ByteArray): ByteArray? = try {
        withTimeout(TIMEOUT_MS) {
            val nodes = capabilities
                .getCapability(WearPaths.CAPABILITY_PHONE, CapabilityClient.FILTER_REACHABLE)
                .await().nodes
            val phone = nodes.firstOrNull { it.isNearby } ?: nodes.firstOrNull()
            phone?.let { messages.sendRequest(it.id, path, data).await() }
        }
    } catch (e: TimeoutCancellationException) {
        null
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("PhoneClient", "request $path failed", e)
        null
    }

    private companion object {
        /** Leaves time to start the process on the phone. */
        const val TIMEOUT_MS = 8_000L
    }
}
