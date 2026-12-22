package at.ffnd.einsatzkarte.gasdetector

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import kotlin.math.max
import kotlin.math.pow

/** Decoder for the Dräger gas detector profile, mirrors `gasdetector/protocol.ts`. */
object GasProtocol {
    private fun draeger(short: String): UUID =
        UUID.fromString("04bc$short-f669-457e-92d0-75f4b06308cd")

    private fun sig(short: String): UUID =
        UUID.fromString("0000$short-0000-1000-8000-00805f9b34fb")

    val DEVICE_STATE_SERVICE = draeger("0101")
    val DEVICE_STATE_CHAR = draeger("0102")
    val MEASUREMENT_SERVICE = draeger("0201")
    val CHANNEL_VALUE_CHAR = draeger("0202")
    val CHANNEL_STATE_CHAR = draeger("0203")
    val CHANNEL_INFO_DESCRIPTOR = draeger("0210")
    val CHANNEL_ID_DESCRIPTOR = draeger("0211")
    val DESCRIPTOR_CHANGED_CHAR = sig("2a7d")
    val DEVICE_INFO_SERVICE = sig("180a")
    val MODEL_NAME_CHAR = draeger("0001")
    val SERIAL_NUMBER_CHAR = sig("2a25")
    val BATTERY_SERVICE = sig("180f")
    val BATTERY_LEVEL_CHAR = sig("2a19")
    val CLIENT_CONFIG_DESCRIPTOR = sig("2902")

    private const val INVALID_RAW = 0x7f7fffff

    data class Value(val value: Double?, val decimals: Int)
    data class ChannelInfo(val id: Long, val gas: String, val cas: String, val unit: String)

    private fun littleEndian(data: ByteArray): ByteBuffer =
        ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)

    fun parseValue(data: ByteArray): Value {
        val raw = littleEndian(data).int
        if (raw == INVALID_RAW) return Value(null, 0)
        val exponent = raw shr 24
        val mantissa = (raw shl 8) shr 8
        // Dividing by a power of ten keeps 209e-1 at 20.9; multiplying by 0.1 does not.
        val value =
            if (exponent < 0) mantissa / 10.0.pow(-exponent) else mantissa * 10.0.pow(exponent)
        return Value(value, max(0, -exponent))
    }

    fun parseChannelId(data: ByteArray): Long = littleEndian(data).int.toLong() and 0xffffffffL

    fun parseChannelInfo(data: ByteArray): ChannelInfo {
        val id = parseChannelId(data)
        val parts = String(data, 4, data.size - 4, Charsets.US_ASCII).split('\u0000').map { it.trim() }
        fun part(i: Int) = parts.getOrElse(i) { "" }
        return ChannelInfo(id, part(0), part(1), part(2))
    }

    fun parseFlags(data: ByteArray): Int = littleEndian(data).short.toInt() and 0xffff
}
