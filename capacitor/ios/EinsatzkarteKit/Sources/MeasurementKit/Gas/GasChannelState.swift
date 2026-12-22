/// Current data of one channel. After a unit change every number is ambiguous
/// until the new unit has been read, so values are ignored meanwhile.
/// Not thread-safe, the session guards it.
public struct GasChannelState {
    public private(set) var data: GasChannel
    private var reloads = 0

    public init(_ info: GasProtocol.ChannelInfo) {
        data = GasChannel(
            id: info.id, gas: info.gas, cas: info.cas, unit: info.unit, value: nil, decimals: 0, state: 0, updatedAt: 0
        )
    }

    public mutating func setValue(_ value: GasProtocol.Value, nowMs: Int64) {
        guard reloads == 0 else { return }
        data.value = value.value
        data.decimals = value.decimals
        data.updatedAt = nowMs
    }

    public mutating func setState(_ state: Int) { data.state = state }

    public mutating func infoChanged() {
        reloads += 1
        data.value = nil
    }

    public mutating func infoLoaded(_ info: GasProtocol.ChannelInfo, _ value: GasProtocol.Value, nowMs: Int64) {
        reloads -= 1
        // Changed again meanwhile: the next reload supplies the matching pair.
        guard reloads == 0 else { return }
        data.gas = info.gas
        data.cas = info.cas
        data.unit = info.unit
        setValue(value, nowMs: nowMs)
    }
}
