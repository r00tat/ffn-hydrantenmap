package at.ffnd.einsatzkarte.wear

import android.content.Intent
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.wear.remote.interactions.RemoteActivityHelper
import at.ffnd.einsatzkarte.wearlink.WearPaths
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable

/** Bridge for the page; the contract is in `nativeWear.ts`. */
@CapacitorPlugin(name = "Wear")
class WearPlugin : Plugin() {

    @PluginMethod
    fun updateContext(call: PluginCall) {
        val json = call.getObject("context")?.toString()
        if (json == null || WearContext.parse(json) == null) {
            call.reject("context missing or invalid")
            return
        }
        WearContextStore(context).save(json)
        WearStatePush.push(context)
        call.resolve()
    }

    @PluginMethod
    fun clearContext(call: PluginCall) {
        WearContextStore(context).clear()
        WearStatePush.push(context)
        call.resolve()
    }

    @PluginMethod
    fun getWatchStatus(call: PluginCall) {
        val nodes = Wearable.getNodeClient(context).connectedNodes
        val watches = Wearable.getCapabilityClient(context)
            .getCapability(WearPaths.CAPABILITY_WATCH, CapabilityClient.FILTER_REACHABLE)
        Tasks.whenAll(nodes, watches)
            .addOnSuccessListener {
                call.resolve(
                    JSObject()
                        .put("connected", nodes.result.isNotEmpty())
                        .put("installed", watches.result.nodes.isNotEmpty()),
                )
            }
            // Phones without Wear OS support in Google Play services.
            .addOnFailureListener { call.reject("no Wear OS support", it) }
    }

    @PluginMethod
    fun openStoreOnWatch(call: PluginCall) {
        val store = Intent(Intent.ACTION_VIEW)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setData(Uri.parse("market://details?id=${context.packageName}"))
        val opened = RemoteActivityHelper(context).startRemoteActivity(store)
        opened.addListener(
            {
                try {
                    opened.get()
                    call.resolve()
                } catch (e: Exception) {
                    call.reject("opening the store on the watch failed", e)
                }
            },
            ContextCompat.getMainExecutor(context),
        )
    }
}
