import Foundation

public struct GasChannel: Hashable, Sendable {
    public let id: Int64
    public var gas: String
    public var cas: String
    public var unit: String
    /// `nil`: the device has no valid value. Never treat as 0.
    public var value: Double?
    public var decimals: Int
    public var state: Int
    public var updatedAt: Int64

    public init(
        id: Int64, gas: String, cas: String, unit: String, value: Double?, decimals: Int, state: Int, updatedAt: Int64
    ) {
        self.id = id
        self.gas = gas
        self.cas = cas
        self.unit = unit
        self.value = value
        self.decimals = decimals
        self.state = state
        self.updatedAt = updatedAt
    }

    public var label: String {
        if gas.isEmpty { return "Kanal \(id)" }
        // Some firmwares send formulas in lower case ("ch4").
        let isLowerCaseFormula = gas.utf8.count <= 4 && gas.utf8.allSatisfy(isLowerAlphanumeric)
        return isLowerCaseFormula ? gas.uppercased() : gas
    }

    public var stateLabels: [String] {
        Self.stateLabelTable.filter { state & $0.mask != 0 }.map(\.label)
    }

    /// e.g. "CO 5 ppm", `nil` without a valid value.
    public func valueText() -> String? {
        guard let value else { return nil }
        let unitText = unit == "mg/m3" ? "mg/m³" : unit
        return "\(label) \(JavaFormat.fixed(value, decimals: decimals)) \(unitText)"
    }

    private static let stateLabelTable: [(mask: Int, label: String)] = [
        (0x0003, "A1"),
        (0x000c, "A2"),
        (0x0030, "A3"),
        (0x0040, "STEL"),
        (0x0080, "TWA"),
        (0x0100, "Kanalfehler"),
        (0x0200, "Kanalwarnung"),
    ]
}

/// Snapshot of all channels. Field keys, texts and rules must match
/// `gasdetector/reading.ts` and `GasReading.kt`: all write into the same layers.
public struct GasReading: Hashable, Sendable {
    public static let staleAfterMs: Int64 = 15_000

    public var timestampMs: Int64
    public var channels: [GasChannel]
    public var batteryPct: Int?
    public var deviceState: Int
    public var model: String?
    public var serial: String?

    public init(
        timestampMs: Int64, channels: [GasChannel], batteryPct: Int? = nil,
        deviceState: Int = 0, model: String? = nil, serial: String? = nil
    ) {
        self.timestampMs = timestampMs
        self.channels = channels
        self.batteryPct = batteryPct
        self.deviceState = deviceState
        self.model = model
        self.serial = serial
    }

    public var deviceError: Bool { deviceState & 0x0001 != 0 }
    public var deviceWarning: Bool { deviceState & 0x0002 != 0 }

    /// One key per gas and unit, so a switch from %LEL to Vol% never mixes numbers.
    public func fieldKeys() -> [String] {
        var used = Set<String>()
        return channels.map { c in
            var gas = slug(c.gas)
            if gas.isEmpty { gas = "ch\(c.id)" }
            var unit = slug(c.unit)
            if unit == "lel" || unit == "lie" { unit = "ueg" }
            let base = (gas.first!.isNumber ? "g" : "") + "\(gas)_\(unit)"
            let key = used.contains(base) ? "\(base)_\(c.id)" : base
            used.insert(key)
            return key
        }
    }

    public func statusText() -> String {
        var parts: [String] = channels.compactMap { c in
            let labels = c.stateLabels + (c.value == nil ? ["kein Messwert"] : [])
            return labels.isEmpty ? nil : "\(c.label): \(labels.joined(separator: " + "))"
        }
        if deviceError { parts.append("Gerätefehler") }
        if deviceWarning { parts.append("Gerätewarnung") }
        return parts.isEmpty ? "OK" : parts.joined(separator: ", ")
    }

    public func valuesText() -> String {
        channels.compactMap { $0.valueText() }.joined(separator: " | ")
    }

    public func withoutStaleValues(nowMs: Int64) -> GasReading {
        var copy = self
        for i in copy.channels.indices where nowMs - copy.channels[i].updatedAt > Self.staleAfterMs {
            copy.channels[i].value = nil
        }
        return copy
    }

    public func fieldData(deviceLabel: String) -> [String: Any] {
        var data: [String: Any] = [:]
        for (key, channel) in zip(fieldKeys(), channels) {
            if let value = channel.value { data[key] = value }
        }
        data["status"] = statusText()
        data["device"] = deviceLabel
        return data
    }
}

private func isLowerAlphanumeric(_ byte: UInt8) -> Bool {
    (UInt8(ascii: "a")...UInt8(ascii: "z")).contains(byte) || (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(byte)
}

private func slug(_ text: String) -> String {
    String(decoding: text.lowercased().utf8.filter(isLowerAlphanumeric), as: UTF8.self)
}
