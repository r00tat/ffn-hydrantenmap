package at.ffnd.einsatzkarte.gasdetector

import at.ffnd.einsatzkarte.radiacode.track.SampleRate
import at.ffnd.einsatzkarte.radiacode.track.TrackConfig
import at.ffnd.einsatzkarte.radiacode.track.TrackWeather
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Bridge to [GasDetectorService]; the contract is in `gasdetector/plugin.ts`. */
@CapacitorPlugin(name = "GasDetector")
class GasDetectorPlugin : Plugin() {

    override fun load() {
        active = this
    }

    override fun handleOnDestroy() {
        if (active === this) active = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        val address = call.getString("deviceAddress")
        if (address.isNullOrBlank()) {
            call.reject("deviceAddress required")
            return
        }
        try {
            GasDetectorService.connect(context, address, call.getString("deviceName").orEmpty())
            call.resolve()
        } catch (e: IllegalStateException) {
            // Android refuses to start a foreground service from the background.
            call.reject("service could not be started", e)
        }
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        GasDetectorService.instance?.requestDisconnect()
        call.resolve()
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        val service = GasDetectorService.instance
        val result = JSObject()
        result.put("state", (service?.state ?: GasDetectorService.State.DISCONNECTED).wireName)
        service?.deviceAddress?.let { result.put("deviceAddress", it) }
        service?.deviceName?.let { result.put("deviceName", it) }
        service?.trackLayerId?.let { result.put("trackLayerId", it) }
        service?.reading?.let { result.put("reading", toJson(it)) }
        call.resolve(result)
    }

    @PluginMethod
    fun startTrack(call: PluginCall) {
        val firecallId = call.getString("firecallId")
        val layerId = call.getString("layerId")
        if (firecallId.isNullOrBlank() || layerId.isNullOrBlank()) {
            call.reject("firecallId and layerId required")
            return
        }
        val service = GasDetectorService.instance
        if (service?.deviceAddress == null) {
            call.reject("no gas detector connected")
            return
        }
        val rate = try {
            sampleRate(call)
        } catch (e: IllegalArgumentException) {
            call.reject(e.message, e)
            return
        }
        service.requestStartTrack(
            TrackConfig(
                firecallId = firecallId,
                layerId = layerId,
                sampleRate = rate,
                deviceLabel = call.getString("deviceLabel").orEmpty(),
                creator = call.getString("creator").orEmpty(),
                firestoreDb = call.getString("firestoreDb").orEmpty(),
            ),
        )
        call.resolve()
    }

    @PluginMethod
    fun stopTrack(call: PluginCall) {
        GasDetectorService.instance?.requestStopTrack()
        call.resolve()
    }

    /** Also applies to the Radiacode recording, see [TrackWeather]. */
    @PluginMethod
    fun setWeather(call: PluginCall) {
        val fields = call.getObject("fields")
        val expiresAt = call.getLong("expiresAt")
        if (fields == null || expiresAt == null) {
            call.reject("fields and expiresAt required")
            return
        }
        TrackWeather.set(fields.keys().asSequence().associateWith { fields.get(it) }, expiresAt)
        call.resolve()
    }

    private fun sampleRate(call: PluginCall): SampleRate {
        val kind = call.getString("sampleRateKind") ?: "normal"
        if (kind != "custom") return SampleRate.fromString(kind)
        return SampleRate.Custom(
            maxIntervalSec = call.getDouble("customIntervalSec"),
            minDistanceMeters = call.getDouble("customDistanceM"),
            // A dose rate means nothing for gases.
            minDoseRateDeltaUSvH = null,
        )
    }

    companion object {
        @Volatile private var active: GasDetectorPlugin? = null

        internal fun emitReading(reading: GasReading) {
            active?.notifyListeners("reading", toJson(reading))
        }

        internal fun emitState(
            state: GasDetectorService.State,
            failure: GasDetectorService.Failure? = null,
        ) {
            val event = JSObject().put("state", state.wireName)
            failure?.let { event.put("failure", it.wireName) }
            active?.notifyListeners("connectionState", event)
        }

        internal fun emitTrackStopped() {
            active?.notifyListeners("trackStopped", JSObject())
        }

        private fun toJson(reading: GasReading): JSObject {
            val channels = JSArray()
            reading.channels.forEach { c ->
                val channel = JSObject()
                    .put("id", c.id)
                    .put("gas", c.gas)
                    .put("cas", c.cas)
                    .put("unit", c.unit)
                    .put("decimals", c.decimals)
                    .put("state", c.state)
                    .put("updatedAt", c.updatedAt)
                // Left out instead of null: "no value" must never arrive as 0.
                c.value?.let { channel.put("value", it) }
                channels.put(channel)
            }
            val json = JSObject()
                .put("timestamp", reading.timestampMs)
                .put("channels", channels)
                .put("deviceError", reading.deviceError)
                .put("deviceWarning", reading.deviceWarning)
            reading.batteryPct?.let { json.put("batteryPct", it) }
            reading.model?.let { json.put("model", it) }
            reading.serial?.let { json.put("serial", it) }
            return json
        }
    }
}
