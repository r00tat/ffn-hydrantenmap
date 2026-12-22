import Foundation

/// Port of `radiacode-python/src/radiacode/radiacode.py` (`RadiaCode` class).
///
/// Owns a ``Transport`` for its lifetime. The initializer blocks on a
/// synchronous handshake (SET_EXCHANGE, SET_TIME, DEVICE_TIME=0, GET_VERSION,
/// CONFIGURATION) and must NOT be called on the main thread.
///
/// When the transport drops, the next call throws ``ConnectionClosed`` and the
/// instance is dead; the caller creates a new one to reconnect.
///
/// Not thread-safe: apart from ``close()``, which may come from any thread,
/// calls belong on one worker thread.
public final class RadiaCode {
    private let transport: Transport
    private var seq = 0
    private var baseTimeValue = Date()
    private var spectrumFormatVersion = 0

    /// Runs the handshake on an already connected transport. If it fails, the
    /// transport is closed, because the caller never gets an instance to close.
    public init(_ transport: Transport, ignoreFirmwareCompatibilityCheck: Bool = false) throws {
        self.transport = transport
        do {
            try handshake(ignoreFirmwareCompatibilityCheck)
        } catch {
            transport.close()
            throw error
        }
    }

    private func handshake(_ ignoreFirmwareCompatibilityCheck: Bool) throws {
        try execute(.SET_EXCHANGE, [0x01, 0xFF, 0x12, 0xFF])
        try setLocalTime(Calendar(identifier: .gregorian).dateComponents(
            [.year, .month, .day, .hour, .minute, .second], from: Date()
        ))
        try deviceTime(0)
        baseTimeValue = Date(timeIntervalSinceNow: 128)
        let target = try fwVersion().target
        if !ignoreFirmwareCompatibilityCheck && (target.major, target.minor) < (4, 8) {
            throw RadiaCodeException.IncompatibleFirmware(version: "\(target.major).\(target.minor)")
        }
        // Split by scalar: as a Character, "\r\n" would not match "\n".
        for line in try configuration().unicodeScalars.split(separator: "\n") {
            let line = String(line)
            guard line.hasPrefix("SpecFormatVersion") else { continue }
            let parts = line.components(separatedBy: "=")
            guard parts.count > 1,
                  let version = Int32(parts[1].trimmingCharacters(in: .whitespacesAndNewlines))
            else { throw RadiaCodeException.InvalidArgument("malformed configuration line '\(line)'") }
            spectrumFormatVersion = Int(version)
            break
        }
    }

    /// Reference timestamp for the `DATA_BUF` ts_offset.
    public func baseTime() -> Date { baseTimeValue }

    /// Closes the underlying transport.
    public func close() { transport.close() }

    /// Send a wire-protocol request and return the parsed response body.
    /// Wraps the request in `<I>(len) <HBB>(cmd, 0, seq)` framing, sends it,
    /// and checks that the 4-byte echo header in the response matches.
    @discardableResult
    public func execute(
        _ reqType: Command, _ args: [UInt8]? = nil, timeoutMs: Int64 = 10_000
    ) throws -> BytesBuffer {
        let reqSeqNo = 0x80 + seq
        seq = (seq + 1) % 32
        let header = u32leArr(reqType.value | reqSeqNo << 24)
        let request = header + (args ?? [])
        let response = try transport.execute(u32leArr(request.count) + request, timeoutMs: timeoutMs)
        let respHeader = try response.bytes(4)
        if header != respHeader {
            throw RadiaCodeException.HeaderMismatch(reqHex: hexLower(header), respHex: hexLower(respHeader))
        }
        return response
    }

    /// Issue an `RD_VIRT_STRING` for the given command/VS/VSFR identifier.
    public func readRequest(_ commandId: Int, timeoutMs: Int64 = 10_000) throws -> BytesBuffer {
        let r = try execute(.RD_VIRT_STRING, u32leArr(commandId), timeoutMs: timeoutMs)
        let retcode = try r.u32Le()
        let flen = toInt32(try r.u32Le())
        if retcode != 1 { throw RadiaCodeException.BadRetcode(context: "commandId=\(commandId)", retcode: retcode) }
        var data = r.remaining()
        // HACK: workaround for a bug in newer firmware, a trailing 0x00
        if data.count == flen + 1 && data.last == 0 { data.removeLast() }
        if data.count != flen {
            throw RadiaCodeException.SizeMismatch(context: "commandId=\(commandId)", got: data.count, expected: flen)
        }
        return BytesBuffer(data)
    }

    public func readRequest(_ vs: Vs, timeoutMs: Int64 = 10_000) throws -> BytesBuffer {
        try readRequest(vs.value, timeoutMs: timeoutMs)
    }

    public func readRequest(_ vsfr: Vsfr, timeoutMs: Int64 = 10_000) throws -> BytesBuffer {
        try readRequest(vsfr.value, timeoutMs: timeoutMs)
    }

    /// Issue a `WR_VIRT_SFR` to the given identifier.
    public func writeRequest(_ commandId: Int, _ data: [UInt8]? = nil) throws {
        let r = try execute(.WR_VIRT_SFR, u32leArr(commandId) + (data ?? []))
        try expectSuccess(r, "writeRequest commandId=\(commandId)")
        try expectEmpty(r, "writeRequest commandId=\(commandId)")
    }

    public func writeRequest(_ vsfr: Vsfr, _ data: [UInt8]? = nil) throws {
        try writeRequest(vsfr.value, data)
    }

    /// Batch-read multiple VSFRs in one round trip. Each raw u32 value is
    /// decoded by the register's ``VsfrFormat`` (`Int`, `Float` or `Bool`).
    public func batchReadVsfrs(_ vsfrIds: [Vsfr]) throws -> [Any] {
        let n = vsfrIds.count
        if n == 0 { throw RadiaCodeException.InvalidArgument("No VSFRs specified") }
        let r = try execute(.RD_VIRT_SFR_BATCH, u32leArr(n) + vsfrIds.flatMap { u32leArr($0.value) })
        let validity = toInt32(try r.u32Le())
        let expected = validityMask(n)
        if validity != expected { throw RadiaCodeException.InvalidValidityFlags(got: validity, expected: expected) }
        let raw = try vsfrIds.map { _ in toInt32(try r.u32Le()) }
        // r should be empty at this point; not enforced, Python doesn't either.
        return try zip(vsfrIds, raw).map { id, value in
            guard let format = id.format else {
                throw RadiaCodeException.InvalidArgument("\(id) has no registered format")
            }
            return format.decode(value)
        }
    }

    /// Get the device status flags.
    public func status() throws -> String {
        let r = try execute(.GET_STATUS)
        let flags = try r.u32Le()
        try expectEmpty(r, "status")
        return "status flags: (\(flags),)" // like Python prints a single-element tuple
    }

    /// Set the device's local clock from calendar fields in local time.
    public func setLocalTime(_ dt: DateComponents) throws {
        guard let year = dt.year, let month = dt.month, let day = dt.day,
              let hour = dt.hour, let minute = dt.minute, let second = dt.second
        else { throw RadiaCodeException.InvalidArgument("setLocalTime needs year to second") }
        let fields = [day, month, year - 2000, 0, second, minute, hour, 0]
        try execute(.SET_TIME, fields.map { UInt8(truncatingIfNeeded: $0) })
    }

    /// Returns a human-readable firmware-signature string.
    public func fwSignature() throws -> String {
        let r = try execute(.FW_SIGNATURE)
        let signature = try r.u32Le()
        let filename = try r.unpackString()
        let idstring = try r.unpackString()
        return "Signature: \(hex8(signature)), FileName=\"\(filename)\", IdString=\"\(idstring)\""
    }

    /// Returns boot and target firmware versions.
    public func fwVersion() throws -> (boot: FwVersion, target: FwVersion) {
        let r = try execute(.GET_VERSION)
        let bootMinor = try r.u16Le()
        let bootMajor = try r.u16Le()
        let bootDate = try r.unpackString()
        let targetMinor = try r.u16Le()
        let targetMajor = try r.u16Le()
        let targetDate = try r.unpackString()
        try expectEmpty(r, "fwVersion")
        return (
            FwVersion(major: bootMajor, minor: bootMinor, date: bootDate),
            FwVersion(
                major: targetMajor,
                minor: targetMinor,
                date: targetDate.trimmingCharacters(in: CharacterSet(charactersIn: "\0"))
            )
        )
    }

    /// Returns the hardware serial number as hyphen-separated hex groups.
    public func hwSerialNumber() throws -> String {
        let r = try execute(.GET_SERIAL)
        let serialLen = toInt32(try r.u32Le())
        if serialLen % 4 != 0 {
            throw RadiaCodeException.SizeMismatch(
                context: "hwSerialNumber serial_len%4", got: serialLen % 4, expected: 0
            )
        }
        var groups: [String] = []
        while groups.count < serialLen / 4 { groups.append(hex8(try r.u32Le())) }
        try expectEmpty(r, "hwSerialNumber")
        return groups.joined(separator: "-")
    }

    /// Returns the device's configuration string (cp1251).
    public func configuration() throws -> String {
        let bytes = try readRequest(Vs.CONFIGURATION).remaining()
        return String(bytes: bytes, encoding: .windowsCP1251)
            // 0x98 is undefined in cp1251; replace it like Java does instead of failing.
            ?? bytes.map { String(bytes: [$0], encoding: .windowsCP1251) ?? "\u{FFFD}" }.joined()
    }

    public func textMessage() throws -> String { asciiString(try readRequest(Vs.TEXT_MESSAGE).remaining()) }
    public func serialNumber() throws -> String { asciiString(try readRequest(Vs.SERIAL_NUMBER).remaining()) }
    public func commands() throws -> String { asciiString(try readRequest(Vs.SFR_FILE).remaining()) }

    /// Set the device-side time counter. Called with `0` during the handshake.
    public func deviceTime(_ v: Int) throws { try writeRequest(Vsfr.DEVICE_TIME, u32leArr(v)) }

    /// Read the measurement records buffered since the last call. Polling
    /// callers should pass a tighter `timeoutMs` than the default, so that a
    /// half-dead BLE link is detected within the polling cadence.
    public func dataBuf(timeoutMs: Int64 = 10_000) throws -> [DataBufRecord] {
        try DataBufDecoder.decode(try readRequest(Vs.DATA_BUF, timeoutMs: timeoutMs), baseTimeValue)
    }

    /// Current spectrum (resets on ``spectrumReset()``).
    public func spectrum() throws -> Spectrum {
        try SpectrumDecoder.decode(try readRequest(Vs.SPECTRUM), formatVersion: spectrumFormatVersion)
    }

    /// Accumulated spectrum (does not reset).
    public func spectrumAccum() throws -> Spectrum {
        try SpectrumDecoder.decode(try readRequest(Vs.SPEC_ACCUM), formatVersion: spectrumFormatVersion)
    }

    /// Reset the accumulated dose to zero.
    public func doseReset() throws { try writeRequest(Vsfr.DOSE_RESET) }

    /// Reset the current spectrum to zero.
    public func spectrumReset() throws {
        let r = try execute(.WR_VIRT_STRING, u32leArr(Vs.SPECTRUM.value) + u32leArr(0))
        try expectSuccess(r, "spectrumReset")
        try expectEmpty(r, "spectrumReset")
    }

    /// Returns the energy-calibration coefficients `[a0, a1, a2]`.
    public func energyCalib() throws -> [Float] {
        let r = try readRequest(Vs.ENERGY_CALIB)
        return [try r.f32Le(), try r.f32Le(), try r.f32Le()]
    }

    /// Sets the energy-calibration coefficients `[a0, a1, a2]`.
    public func setEnergyCalib(_ coef: [Float]) throws {
        if coef.count != 3 {
            throw RadiaCodeException.InvalidArgument("coef must have 3 elements, got \(coef.count)")
        }
        let pc = coef.flatMap(f32leArr)
        let r = try execute(.WR_VIRT_STRING, u32leArr(Vs.ENERGY_CALIB.value) + u32leArr(pc.count) + pc)
        try expectSuccess(r, "setEnergyCalib")
    }

    /// Set the device-UI language ("ru" or "en").
    public func setLanguage(_ lang: String = "ru") throws {
        if lang != "ru" && lang != "en" {
            throw RadiaCodeException.InvalidArgument("unsupported lang value '\(lang)' - use 'ru' or 'en'")
        }
        try writeRequest(Vsfr.DEVICE_LANG, u32leArr(lang == "en" ? 1 : 0))
    }

    public func setDeviceOn(_ on: Bool) throws { try writeRequest(Vsfr.DEVICE_ON, u32leArr(on ? 1 : 0)) }
    public func setSoundOn(_ on: Bool) throws { try writeRequest(Vsfr.SOUND_ON, u32leArr(on ? 1 : 0)) }
    public func setVibroOn(_ on: Bool) throws { try writeRequest(Vsfr.VIBRO_ON, u32leArr(on ? 1 : 0)) }

    public func setSoundCtrl(_ ctrls: [Ctrl]) throws {
        try writeRequest(Vsfr.SOUND_CTRL, u32leArr(ctrls.reduce(0) { $0 | $1.mask }))
    }

    public func setVibroCtrl(_ ctrls: [Ctrl]) throws {
        if ctrls.contains(.CLICKS) {
            throw RadiaCodeException.InvalidArgument("CTRL.CLICKS not supported for vibro")
        }
        try writeRequest(Vsfr.VIBRO_CTRL, u32leArr(ctrls.reduce(0) { $0 | $1.mask }))
    }

    public func setDisplayOffTime(_ seconds: Int) throws {
        guard let v = [5, 10, 15, 30].firstIndex(of: seconds) else {
            throw RadiaCodeException.InvalidArgument("seconds must be one of {5,10,15,30}, got \(seconds)")
        }
        try writeRequest(Vsfr.DISP_OFF_TIME, u32leArr(v))
    }

    public func setDisplayBrightness(_ brightness: Int) throws {
        if !(0...9).contains(brightness) {
            throw RadiaCodeException.InvalidArgument("brightness must be in 0..9, got \(brightness)")
        }
        try writeRequest(Vsfr.DISP_BRT, u32leArr(brightness))
    }

    public func setDisplayDirection(_ direction: DisplayDirection) throws {
        try writeRequest(Vsfr.DISP_DIR, u32leArr(direction.value))
    }

    /// Read the current alarm limits.
    public func getAlarmLimits() throws -> AlarmLimits {
        let resp = try batchReadVsfrs([
            .CR_LEV1_cp10s, .CR_LEV2_cp10s,
            .DR_LEV1_uR_h, .DR_LEV2_uR_h,
            .DS_LEV1_uR, .DS_LEV2_uR,
            .DS_UNITS, .CR_UNITS,
        ])
        // The levels are unsigned, the U32 format returns them signed.
        let levels = resp[..<6].map { Double(UInt32(truncatingIfNeeded: $0 as? Int ?? 0)) }
        let doseUnitSv = resp[6] as? Bool ?? false
        let countUnitCpm = resp[7] as? Bool ?? false
        let doseMul = doseUnitSv ? 100.0 : 1.0
        let countMul = countUnitCpm ? 60.0 : 1.0
        return AlarmLimits(
            l1CountRate: levels[0] / 10 * countMul,
            l2CountRate: levels[1] / 10 * countMul,
            countUnit: countUnitCpm ? "cpm" : "cps",
            l1DoseRate: levels[2] / doseMul,
            l2DoseRate: levels[3] / doseMul,
            l1Dose: levels[4] / 1e6 / doseMul,
            l2Dose: levels[5] / 1e6 / doseMul,
            doseUnit: doseUnitSv ? "Sv" : "R"
        )
    }

    /// Set one or more alarm limits in a single batch write. Each non-nil
    /// argument is included; at least one must be given. Returns true iff the
    /// device confirmed all writes (validity bitmask matches `(1<<n)-1`).
    public func setAlarmLimits(
        l1CountRate: Double? = nil, l2CountRate: Double? = nil,
        l1DoseRate: Double? = nil, l2DoseRate: Double? = nil,
        l1Dose: Double? = nil, l2Dose: Double? = nil,
        doseUnitSv: Bool? = nil, countUnitCpm: Bool? = nil
    ) throws -> Bool {
        var ids: [Vsfr] = []
        var values: [Int] = []

        let doseMul = doseUnitSv == true ? 100.0 : 1.0
        let countMul = countUnitCpm.map { $0 ? 1.0 / 6.0 : 10.0 } ?? 1.0

        let limits: [(Double?, Double, Vsfr, String)] = [
            (l1CountRate, countMul, .CR_LEV1_cp10s, "l1_count_rate"),
            (l2CountRate, countMul, .CR_LEV2_cp10s, "l2_count_rate"),
            (l1DoseRate, doseMul, .DR_LEV1_uR_h, "l1_dose_rate"),
            (l2DoseRate, doseMul, .DR_LEV2_uR_h, "l2_dose_rate"),
            (l1Dose, doseMul, .DS_LEV1_uR, "l1_dose"),
            (l2Dose, doseMul, .DS_LEV2_uR, "l2_dose"),
        ]
        for (limit, mul, id, name) in limits {
            guard let limit else { continue }
            // A value beyond the u32 register cannot be sent; NaN fails here as well.
            guard limit >= 0, let raw = UInt32(exactly: (limit * mul).rounded()) else {
                throw RadiaCodeException.InvalidArgument("bad \(name)")
            }
            ids.append(id)
            values.append(Int(raw))
        }
        if let doseUnitSv { ids.append(.DS_UNITS); values.append(doseUnitSv ? 1 : 0) }
        if let countUnitCpm { ids.append(.CR_UNITS); values.append(countUnitCpm ? 1 : 0) }

        let n = ids.count
        if n == 0 { throw RadiaCodeException.InvalidArgument("No limits specified") }

        let payload = u32leArr(n) + ids.flatMap { u32leArr($0.value) } + values.flatMap(u32leArr)
        let resp = try execute(.WR_VIRT_SFR_BATCH, payload)
        return toInt32(try resp.u32Le()) == validityMask(n)
    }

    /// Convert a spectrometer channel number to energy (keV).
    public static func spectrumChannelToEnergy(_ channel: Int, _ a0: Float, _ a1: Float, _ a2: Float) -> Float {
        let ch = Float(channel)
        return a0 + a1 * ch + a2 * ch * ch
    }

    private func expectSuccess(_ r: BytesBuffer, _ context: String) throws {
        let retcode = try r.u32Le()
        if retcode != 1 { throw RadiaCodeException.BadRetcode(context: context, retcode: retcode) }
    }

    private func expectEmpty(_ r: BytesBuffer, _ context: String) throws {
        if r.size() != 0 {
            throw RadiaCodeException.SizeMismatch(context: "\(context) trailing", got: r.size(), expected: 0)
        }
    }
}

/// `(1 << n) - 1` in 32-bit arithmetic with Kotlin's masked shift.
private func validityMask(_ n: Int) -> Int {
    Int((Int32(1) &<< Int32(truncatingIfNeeded: n)) &- 1)
}

private func hex8(_ v: Int64) -> String { String(format: "%08X", UInt32(truncatingIfNeeded: v)) }

private func hexLower(_ bytes: [UInt8]) -> String { bytes.map { String(format: "%02x", $0) }.joined() }
