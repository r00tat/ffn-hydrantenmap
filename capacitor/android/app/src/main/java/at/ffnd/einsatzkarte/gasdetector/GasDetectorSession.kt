package at.ffnd.einsatzkarte.gasdetector

import android.bluetooth.BluetoothGattCharacteristic
import android.content.Context
import android.util.Log
import java.io.IOException
import java.util.concurrent.ExecutorService

/**
 * Reads all channels of a connected detector and keeps them current.
 * [start] and [refreshSilentChannels] run on [worker], notifications arrive on
 * a Bluetooth thread; the channel map is therefore guarded by `this`.
 */
internal class GasDetectorSession(
    context: Context,
    address: String,
    private val worker: ExecutorService,
    private val onReading: (GasReading) -> Unit,
    private val onLost: () -> Unit,
) {
    private class Channel(
        val valueChar: BluetoothGattCharacteristic,
        var stateChar: BluetoothGattCharacteristic?,
        var data: GasChannel,
    )

    private val gatt = GasDetectorGatt(context, address, ::onChanged, onLost)
    private val channels = linkedMapOf<Long, Channel>()
    /** What to do with a notification, by characteristic object. */
    private val handlers = HashMap<Int, (ByteArray) -> Unit>()
    private var device = GasReading(0, emptyList())
    /** Until all channels are read, a reading would look like missing gases. */
    @Volatile private var complete = false

    fun start() {
        gatt.open()
        val valueChars = gatt.characteristics(GasProtocol.MEASUREMENT_SERVICE, GasProtocol.CHANNEL_VALUE_CHAR)
        if (valueChars.isEmpty()) {
            throw IOException("no gas channels, Open GATT licence missing?")
        }
        valueChars.forEach(::addChannel)
        gatt.characteristics(GasProtocol.MEASUREMENT_SERVICE, GasProtocol.CHANNEL_STATE_CHAR)
            .forEach(::addState)
        gatt.characteristics(GasProtocol.MEASUREMENT_SERVICE, GasProtocol.DESCRIPTOR_CHANGED_CHAR)
            .forEach(::watchInfo)
        readDeviceValues()
        complete = true
        emit()
    }

    fun close() = gatt.close()

    private fun addChannel(char: BluetoothGattCharacteristic) {
        val info = GasProtocol.parseChannelInfo(
            gatt.readDescriptor(char, GasProtocol.CHANNEL_INFO_DESCRIPTOR),
        )
        val channel = Channel(
            char, null,
            GasChannel(info.id, info.gas, info.cas, info.unit, null, 0, 0, 0),
        )
        synchronized(this) { channels[info.id] = channel }
        subscribe(char) { setValue(channel, it) }
        setValue(channel, gatt.read(char))
    }

    private fun addState(char: BluetoothGattCharacteristic) {
        val channel = channelOf(char) ?: return
        channel.stateChar = char
        subscribe(char) { setState(channel, it) }
        setState(channel, gatt.read(char))
    }

    /** Gas and unit can change while running (PID gas, %LEL to Vol%). */
    private fun watchInfo(char: BluetoothGattCharacteristic) {
        val channel = channelOf(char) ?: return
        subscribe(char) {
            // Until the new unit is known the number must not be shown.
            synchronized(this) { channel.data = channel.data.copy(value = null) }
            worker.execute { guarded { reloadChannel(channel) } }
        }
    }

    private fun reloadChannel(channel: Channel) {
        val info = GasProtocol.parseChannelInfo(
            gatt.readDescriptor(channel.valueChar, GasProtocol.CHANNEL_INFO_DESCRIPTOR),
        )
        val value = gatt.read(channel.valueChar)
        synchronized(this) {
            channel.data = channel.data.copy(gas = info.gas, cas = info.cas, unit = info.unit)
        }
        setValue(channel, value)
        emit()
    }

    private fun readDeviceValues() {
        optional(GasProtocol.DEVICE_STATE_SERVICE, GasProtocol.DEVICE_STATE_CHAR, true) {
            device = device.copy(deviceState = GasProtocol.parseFlags(it))
        }
        optional(GasProtocol.BATTERY_SERVICE, GasProtocol.BATTERY_LEVEL_CHAR, true) {
            device = device.copy(batteryPct = it[0].toInt() and 0xff)
        }
        optional(GasProtocol.DEVICE_INFO_SERVICE, GasProtocol.MODEL_NAME_CHAR, false) {
            device = device.copy(model = text(it))
        }
        optional(GasProtocol.DEVICE_INFO_SERVICE, GasProtocol.SERIAL_NUMBER_CHAR, false) {
            device = device.copy(serial = text(it))
        }
    }

    private fun optional(
        service: java.util.UUID, uuid: java.util.UUID, notify: Boolean, update: (ByteArray) -> Unit,
    ) {
        val char = gatt.characteristics(service, uuid).firstOrNull() ?: return
        val locked = { data: ByteArray -> synchronized(this) { update(data) } }
        try {
            locked(gatt.read(char))
            if (notify) subscribe(char, locked)
        } catch (e: IOException) {
            Log.w(TAG, "optional value $uuid not available", e)
        }
    }

    /**
     * A silent channel is either unchanged or cut off. Reading it tells the
     * difference and confirms the value.
     */
    fun refreshSilentChannels() = guarded {
        val now = System.currentTimeMillis()
        val silent = synchronized(this) {
            channels.values.filter { now - it.data.updatedAt >= REFRESH_AFTER_MS }
        }
        silent.forEach { channel ->
            channel.stateChar?.let { setState(channel, gatt.read(it)) }
            setValue(channel, gatt.read(channel.valueChar))
        }
        if (silent.isNotEmpty()) emit()
    }

    private fun guarded(block: () -> Unit) {
        try {
            block()
        } catch (e: IOException) {
            Log.w(TAG, "connection no longer usable", e)
            onLost()
        }
    }

    private fun channelOf(char: BluetoothGattCharacteristic): Channel? {
        val id = GasProtocol.parseChannelId(gatt.readDescriptor(char, GasProtocol.CHANNEL_ID_DESCRIPTOR))
        return synchronized(this) { channels[id] }
    }

    private fun subscribe(char: BluetoothGattCharacteristic, handler: (ByteArray) -> Unit) {
        synchronized(this) { handlers[char.instanceId] = handler }
        gatt.subscribe(char)
    }

    private fun onChanged(char: BluetoothGattCharacteristic, data: ByteArray) {
        val handler = synchronized(this) { handlers[char.instanceId] } ?: return
        try {
            handler(data)
        } catch (e: RuntimeException) {
            Log.w(TAG, "unreadable notification from ${char.uuid}", e)
            return
        }
        emit()
    }

    private fun setValue(channel: Channel, data: ByteArray) {
        val (value, decimals) = GasProtocol.parseValue(data)
        synchronized(this) {
            channel.data = channel.data.copy(
                value = value, decimals = decimals, updatedAt = System.currentTimeMillis(),
            )
        }
    }

    private fun setState(channel: Channel, data: ByteArray) {
        val state = GasProtocol.parseFlags(data)
        synchronized(this) { channel.data = channel.data.copy(state = state) }
    }

    private fun emit() {
        if (!complete) return
        val reading = synchronized(this) {
            device.copy(
                timestampMs = System.currentTimeMillis(),
                channels = channels.values.map { it.data },
            )
        }
        onReading(reading)
    }

    private fun text(data: ByteArray) = String(data, Charsets.UTF_8).trimEnd('\u0000').trim()

    private companion object {
        const val TAG = "GasDetector"
        const val REFRESH_AFTER_MS = 5_000L
    }
}
