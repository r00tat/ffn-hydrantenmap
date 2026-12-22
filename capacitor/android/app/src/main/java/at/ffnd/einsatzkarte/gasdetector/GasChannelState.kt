package at.ffnd.einsatzkarte.gasdetector

/**
 * Current data of one channel. After a unit change every number is ambiguous
 * until the new unit has been read, so values are ignored meanwhile.
 * Not thread-safe, the session guards it.
 */
internal class GasChannelState(info: GasProtocol.ChannelInfo) {
    var data = GasChannel(info.id, info.gas, info.cas, info.unit, null, 0, 0, 0)
        private set
    private var reloads = 0

    fun setValue(value: GasProtocol.Value, nowMs: Long) {
        if (reloads > 0) return
        data = data.copy(value = value.value, decimals = value.decimals, updatedAt = nowMs)
    }

    fun setState(state: Int) {
        data = data.copy(state = state)
    }

    fun infoChanged() {
        reloads++
        data = data.copy(value = null)
    }

    fun infoLoaded(info: GasProtocol.ChannelInfo, value: GasProtocol.Value, nowMs: Long) {
        reloads--
        // Changed again meanwhile: the next reload supplies the matching pair.
        if (reloads > 0) return
        data = data.copy(gas = info.gas, cas = info.cas, unit = info.unit)
        setValue(value, nowMs)
    }
}
