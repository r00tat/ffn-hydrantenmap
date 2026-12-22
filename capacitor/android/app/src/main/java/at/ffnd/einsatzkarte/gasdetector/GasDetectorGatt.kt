package at.ffnd.einsatzkarte.gasdetector

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.util.Log
import androidx.core.content.ContextCompat
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * One GATT connection to a gas detector. All methods block and must run on the
 * same worker thread: Android allows a single GATT operation at a time.
 *
 * All gas channels share one characteristic UUID, so characteristics are
 * always passed as objects and never looked up by UUID after discovery.
 */
@SuppressLint("MissingPermission")
internal class GasDetectorGatt(
    private val context: Context,
    address: String,
    private val onChanged: (BluetoothGattCharacteristic, ByteArray) -> Unit,
    private val onLost: () -> Unit,
) {
    private sealed interface Event {
        data object Connected : Event
        data object ServicesDiscovered : Event
        /** `source` is the characteristic or descriptor the operation ran on. */
        data class Completed(val source: Any, val status: Int, val data: ByteArray?) : Event
        data class Failed(val message: String) : Event
    }

    private val device: BluetoothDevice =
        (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
            ?.getRemoteDevice(address)
            ?: throw IOException("Bluetooth not available")

    private val events = ArrayBlockingQueue<Event>(16)
    private var gatt: BluetoothGatt? = null
    @Volatile private var established = false
    @Volatile private var closed = false

    fun open() {
        gatt = device.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)
            ?: throw IOException("connectGatt returned null")
        await(CONNECT_TIMEOUT_MS) { it is Event.Connected }
        // Without pairing the detector refuses everything but the basic services.
        ensureBonded()
        check(gatt().discoverServices(), "discoverServices")
        await(OPERATION_TIMEOUT_MS) { it is Event.ServicesDiscovered }
        established = true
    }

    fun close() {
        closed = true
        gatt?.disconnect()
        gatt?.close()
        gatt = null
    }

    fun characteristics(service: UUID, characteristic: UUID): List<BluetoothGattCharacteristic> =
        gatt().getService(service)?.characteristics.orEmpty().filter { it.uuid == characteristic }

    fun read(characteristic: BluetoothGattCharacteristic): ByteArray {
        events.clear()
        check(gatt().readCharacteristic(characteristic), "readCharacteristic")
        return completed(characteristic) ?: throw IOException("empty characteristic")
    }

    fun readDescriptor(characteristic: BluetoothGattCharacteristic, uuid: UUID): ByteArray {
        val descriptor = characteristic.getDescriptor(uuid) ?: throw IOException("no descriptor $uuid")
        events.clear()
        check(gatt().readDescriptor(descriptor), "readDescriptor")
        return completed(descriptor) ?: throw IOException("empty descriptor")
    }

    // The deprecated calls work on every supported API level; the replacements
    // need API 33 and would double each code path.
    @Suppress("DEPRECATION")
    fun subscribe(characteristic: BluetoothGattCharacteristic) {
        val config = characteristic.getDescriptor(GasProtocol.CLIENT_CONFIG_DESCRIPTOR)
            ?: throw IOException("no client configuration")
        check(gatt().setCharacteristicNotification(characteristic, true), "setNotification")
        val notify = characteristic.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0
        config.value =
            if (notify) BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            else BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
        events.clear()
        check(gatt().writeDescriptor(config), "writeDescriptor")
        completed(config)
    }

    private fun gatt(): BluetoothGatt = gatt ?: throw IOException("connection closed")

    private fun check(started: Boolean, operation: String) {
        if (!started) throw IOException("$operation could not be started")
    }

    private fun completed(source: Any): ByteArray? {
        val event = await(OPERATION_TIMEOUT_MS) { it is Event.Completed && it.source === source }
            as Event.Completed
        if (event.status != BluetoothGatt.GATT_SUCCESS) throw IOException("GATT status ${event.status}")
        return event.data
    }

    private fun await(timeoutMs: Long, matches: (Event) -> Boolean): Event {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        while (true) {
            val event = events.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS)
                ?: throw IOException("timeout")
            if (event is Event.Failed) throw IOException(event.message)
            // Anything else is a late answer to an operation that timed out.
            if (matches(event)) return event
        }
    }

    /** Shows the system dialog with the number code; the user confirms on both devices. */
    private fun ensureBonded() {
        if (device.bondState == BluetoothDevice.BOND_BONDED) return
        val states = ArrayBlockingQueue<Int>(8)
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                @Suppress("DEPRECATION")
                val changed = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
                if (changed?.address == device.address) states.offer(device.bondState)
            }
        }
        // Bond changes are system broadcasts, they arrive at an exported receiver only.
        ContextCompat.registerReceiver(
            context, receiver, IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED),
            ContextCompat.RECEIVER_EXPORTED,
        )
        try {
            if (device.bondState == BluetoothDevice.BOND_NONE) check(device.createBond(), "createBond")
            val deadline = System.nanoTime() + BOND_TIMEOUT_MS * 1_000_000L
            while (device.bondState != BluetoothDevice.BOND_BONDED) {
                val state = states.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS)
                    ?: throw PairingFailed("pairing timed out")
                if (state == BluetoothDevice.BOND_NONE) throw PairingFailed("pairing rejected")
            }
        } finally {
            context.unregisterReceiver(receiver)
        }
    }

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            Log.i(TAG, "connection state status=$status newState=$newState")
            if (closed) return
            if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                events.offer(Event.Connected)
                return
            }
            events.clear()
            events.offer(Event.Failed("disconnected, status $status"))
            if (established) onLost()
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            events.offer(
                if (status == BluetoothGatt.GATT_SUCCESS) Event.ServicesDiscovered
                else Event.Failed("service discovery status $status"),
            )
        }

        // The callbacks with a value parameter exist since API 33 and forward
        // to these by default, so overriding the old ones covers all versions.
        @Deprecated("Deprecated in Java")
        @Suppress("DEPRECATION")
        override fun onCharacteristicRead(
            g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int,
        ) {
            events.offer(Event.Completed(characteristic, status, characteristic.value?.copyOf()))
        }

        @Deprecated("Deprecated in Java")
        @Suppress("DEPRECATION")
        override fun onDescriptorRead(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            events.offer(Event.Completed(descriptor, status, descriptor.value?.copyOf()))
        }

        override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            events.offer(Event.Completed(descriptor, status, null))
        }

        @Deprecated("Deprecated in Java")
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
            if (closed) return
            characteristic.value?.let { onChanged(characteristic, it.copyOf()) }
        }
    }

    /** The user has to act; retrying in the background would only reopen the dialog. */
    class PairingFailed(message: String) : IOException(message)

    private companion object {
        const val TAG = "GasDetector"
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val OPERATION_TIMEOUT_MS = 10_000L
        // The detector shows the code for about 30 s.
        const val BOND_TIMEOUT_MS = 45_000L
    }
}
