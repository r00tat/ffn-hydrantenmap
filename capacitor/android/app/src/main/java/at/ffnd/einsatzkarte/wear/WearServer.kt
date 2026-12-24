package at.ffnd.einsatzkarte.wear

import android.content.Context
import android.util.Log
import at.ffnd.einsatzkarte.ServerUrlValidation
import at.ffnd.einsatzkarte.wearlink.WearError
import at.ffnd.einsatzkarte.wearlink.WearReply
import com.getcapacitor.CapConfig
import com.google.firebase.auth.FirebaseAuth
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

/** Calls the routes under `/api/wear` as the user signed in natively. */
class WearServer(private val context: Context) {

    /** [done] is called on an arbitrary thread. */
    fun post(path: String, body: ByteArray, done: (WearReply) -> Unit) {
        val user = FirebaseAuth.getInstance().currentUser
            ?: return done(WearReply.failed(WearError.NOT_SIGNED_IN))
        user.getIdToken(false)
            .addOnSuccessListener(executor) { done(send(path, body, it.token.orEmpty())) }
            .addOnFailureListener(executor) {
                Log.w(TAG, "no token for the server", it)
                done(WearReply.failed(WearError.NO_NETWORK))
            }
    }

    private fun send(path: String, body: ByteArray, token: String): WearReply {
        val connection = try {
            URL(serverUrl().trimEnd('/') + path).openConnection() as HttpURLConnection
        } catch (e: IOException) {
            return WearReply.failed(WearError.FAILED)
        }
        return try {
            connection.requestMethod = "POST"
            connection.connectTimeout = CONNECT_TIMEOUT_MS
            connection.readTimeout = READ_TIMEOUT_MS
            connection.doOutput = true
            // The token belongs to this server only.
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body) }
            val status = connection.responseCode
            val text = (if (status < 400) connection.inputStream else connection.errorStream)
                ?.use { String(it.readBytes()) }
            reply(status, text)
        } catch (e: IOException) {
            Log.w(TAG, "request to $path failed", e)
            WearReply.failed(WearError.NO_NETWORK)
        } finally {
            connection.disconnect()
        }
    }

    /** The same server as the page, see MainActivity. */
    private fun serverUrl(): String {
        val override = context.getSharedPreferences("einsatzkarte", Context.MODE_PRIVATE)
            .getString("server_url_override", null)?.trim()
        return if (ServerUrlValidation.isValidHttpUrl(override)) override!!
        else CapConfig.loadDefault(context).serverUrl
    }

    companion object {
        private const val TAG = "WearServer"
        private const val CONNECT_TIMEOUT_MS = 10_000

        /** The assistant may need several rounds. */
        private const val READ_TIMEOUT_MS = 60_000
        private val executor = Executors.newCachedThreadPool()

        fun reply(status: Int, body: String?): WearReply {
            val json = runCatching { JSONObject(body.orEmpty()) }.getOrNull()
            return when (status) {
                200 -> WearReply.ok(json?.optString("message")?.ifEmpty { null })
                401, 403 -> WearReply.failed(WearError.NOT_ALLOWED)
                // Only here the text is meant for the user.
                409 -> WearReply.failed(WearError.FAILED, json?.optString("error")?.ifEmpty { null })
                else -> WearReply.failed(WearError.FAILED)
            }
        }
    }
}
