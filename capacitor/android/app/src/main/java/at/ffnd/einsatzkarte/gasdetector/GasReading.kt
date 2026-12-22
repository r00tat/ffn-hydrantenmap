package at.ffnd.einsatzkarte.gasdetector

import java.util.Locale

data class GasChannel(
    val id: Long,
    val gas: String,
    val cas: String,
    val unit: String,
    /** `null`: the device has no valid value. Never treat as 0. */
    val value: Double?,
    val decimals: Int,
    val state: Int,
    val updatedAt: Long,
) {
    val label: String
        get() = when {
            gas.isEmpty() -> "Kanal $id"
            // Some firmwares send formulas in lower case ("ch4").
            gas.matches(LOWER_CASE_FORMULA) -> gas.uppercase(Locale.ROOT)
            else -> gas
        }

    val stateLabels: List<String>
        get() = STATE_LABELS.filter { (mask, _) -> state and mask != 0 }.map { it.second }

    /** e.g. "CO 5 ppm", `null` without a valid value. */
    fun valueText(): String? = value?.let {
        val unitText = if (unit == "mg/m3") "mg/m³" else unit
        "$label ${String.format(Locale.US, "%.${decimals}f", it)} $unitText"
    }

    private companion object {
        val LOWER_CASE_FORMULA = Regex("[a-z0-9]{1,4}")
        val STATE_LABELS = listOf(
            0x0003 to "A1",
            0x000c to "A2",
            0x0030 to "A3",
            0x0040 to "STEL",
            0x0080 to "TWA",
            0x0100 to "Kanalfehler",
            0x0200 to "Kanalwarnung",
        )
    }
}

/**
 * Snapshot of all channels. Field keys, texts and rules must match
 * `gasdetector/reading.ts`: both write into the same layers.
 */
data class GasReading(
    val timestampMs: Long,
    val channels: List<GasChannel>,
    val batteryPct: Int? = null,
    val deviceState: Int = 0,
    val model: String? = null,
    val serial: String? = null,
) {
    val deviceError: Boolean get() = deviceState and 0x0001 != 0
    val deviceWarning: Boolean get() = deviceState and 0x0002 != 0

    /** One key per gas and unit, so a switch from %LEL to Vol% never mixes numbers. */
    fun fieldKeys(): List<String> {
        val used = mutableSetOf<String>()
        return channels.map { c ->
            val gas = slug(c.gas).ifEmpty { "ch${c.id}" }
            val unit = slug(c.unit).let { if (it == "lel" || it == "lie") "ueg" else it }
            val base = (if (gas[0].isDigit()) "g" else "") + "${gas}_$unit"
            val key = if (base in used) "${base}_${c.id}" else base
            used += key
            key
        }
    }

    fun statusText(): String {
        val parts = channels.mapNotNull { c ->
            val labels = c.stateLabels + (if (c.value == null) listOf("kein Messwert") else emptyList())
            if (labels.isEmpty()) null else "${c.label}: ${labels.joinToString(" + ")}"
        }.toMutableList()
        if (deviceError) parts += "Gerätefehler"
        if (deviceWarning) parts += "Gerätewarnung"
        return parts.joinToString(", ").ifEmpty { "OK" }
    }

    fun valuesText(): String = channels.mapNotNull { it.valueText() }.joinToString(" | ")

    fun withoutStaleValues(nowMs: Long): GasReading = copy(
        channels = channels.map { if (nowMs - it.updatedAt > STALE_AFTER_MS) it.copy(value = null) else it },
    )

    fun fieldData(deviceLabel: String): Map<String, Any> {
        val data = linkedMapOf<String, Any>()
        fieldKeys().zip(channels).forEach { (key, c) -> c.value?.let { data[key] = it } }
        data["status"] = statusText()
        data["device"] = deviceLabel
        return data
    }

    companion object {
        const val STALE_AFTER_MS = 15_000L

        private fun slug(text: String) =
            text.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]"), "")
    }
}
