import Capacitor
import MeasurementKit

/// Bridge to `GasDetectorService`; the contract is in `gasdetector/plugin.ts`.
@objc(GasDetectorPlugin)
final class GasDetectorPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GasDetectorPlugin"
    let jsName = "GasDetector"
    let pluginMethods: [CAPPluginMethod] = [
        "connect", "disconnect", "getState", "startTrack", "stopTrack", "setWeather",
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    /// Main thread only.
    private static weak var active: GasDetectorPlugin?

    override func load() {
        DispatchQueue.main.async { Self.active = self }
        MeasurementNotifications.activate()
    }

    private func onService(_ block: @escaping (GasDetectorService) -> Void) {
        MeasurementQueue.shared.async { block(.shared) }
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard let address = call.getString("deviceAddress"), !address.isBlank else {
            return call.reject("deviceAddress required")
        }
        onService {
            $0.connect(address, call.getString("deviceName", ""))
            call.resolve()
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        onService {
            $0.shutDown()
            call.resolve()
        }
    }

    @objc func getState(_ call: CAPPluginCall) {
        onService { service in
            var result: [String: Any] = ["state": service.state.rawValue]
            result["deviceAddress"] = service.deviceAddress
            result["deviceName"] = service.deviceName
            result["trackLayerId"] = service.trackLayerId
            result["reading"] = service.reading.map(Self.json)
            call.resolve(result)
        }
    }

    @objc func startTrack(_ call: CAPPluginCall) {
        guard let firecallId = call.getString("firecallId"), !firecallId.isBlank,
              let layerId = call.getString("layerId"), !layerId.isBlank else {
            return call.reject("firecallId and layerId required")
        }
        onService { service in
            guard service.deviceAddress != nil else { return call.reject("no gas detector connected") }
            do {
                service.startTrack(TrackConfig(
                    firecallId: firecallId, layerId: layerId,
                    sampleRate: try call.sampleRate(kind: call.getString("sampleRateKind", "normal"), withDose: false),
                    deviceLabel: call.getString("deviceLabel", ""), creator: call.getString("creator", ""),
                    firestoreDb: call.getString("firestoreDb", "")
                ))
                call.resolve()
            } catch {
                call.reject("\(error)")
            }
        }
    }

    @objc func stopTrack(_ call: CAPPluginCall) {
        onService {
            $0.stopTrack()
            call.resolve()
        }
    }

    /// Also applies to the Radiacode recording, see `TrackWeather`.
    @objc func setWeather(_ call: CAPPluginCall) {
        guard let fields = call.getObject("fields"), let expiresAt = call.getDouble("expiresAt") else {
            return call.reject("fields and expiresAt required")
        }
        TrackWeather.set(fields, expiresAtMs: Int64(expiresAt))
        call.resolve()
    }

    // MARK: Events

    private static func emit(_ event: String, _ data: [String: Any] = [:]) {
        DispatchQueue.main.async { active?.notifyListeners(event, data: data) }
    }

    static func emitReading(_ reading: GasReading) { emit("reading", json(reading)) }

    static func emitState(_ state: GasDetectorService.State, _ failure: GasDetectorService.Failure? = nil) {
        var event = ["state": state.rawValue]
        event["failure"] = failure?.rawValue
        emit("connectionState", event)
    }

    static func emitTrackStopped() { emit("trackStopped") }

    private static func json(_ reading: GasReading) -> [String: Any] {
        var json: [String: Any] = [
            "timestamp": reading.timestampMs,
            "channels": reading.channels.map { c in
                var channel: [String: Any] = [
                    "id": c.id, "gas": c.gas, "cas": c.cas, "unit": c.unit,
                    "decimals": c.decimals, "state": c.state, "updatedAt": c.updatedAt,
                ]
                // Left out instead of null: "no value" must never arrive as 0.
                channel["value"] = c.value
                return channel
            },
            "deviceError": reading.deviceError,
            "deviceWarning": reading.deviceWarning,
        ]
        json["batteryPct"] = reading.batteryPct
        json["model"] = reading.model
        json["serial"] = reading.serial
        return json
    }
}
