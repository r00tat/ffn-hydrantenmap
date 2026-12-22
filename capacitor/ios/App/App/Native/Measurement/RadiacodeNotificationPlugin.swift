import Capacitor
import MeasurementKit

/// Bridge to `BackgroundMeasurementService`; the contract is in
/// `radiacode/radiacodeNotification.ts`. The name comes from Android, where the
/// first version only showed a notification.
@objc(RadiacodeNotificationPlugin)
final class RadiacodeNotificationPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "RadiacodeNotificationPlugin"
    let jsName = "RadiacodeNotification"
    let pluginMethods: [CAPPluginMethod] = [
        "connectNative", "getState", "executeNative", "disconnectNative",
        "startTrackRecording", "stopTrackRecording", "startGpsTrack", "stopGpsTrack",
        "startLiveShare", "stopLiveShare", "updateLiveShareSettings",
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    /// Main thread only.
    private static weak var active: RadiacodeNotificationPlugin?

    override func load() {
        DispatchQueue.main.async { Self.active = self }
        MeasurementNotifications.activate()
    }

    private func onService(_ block: @escaping (BackgroundMeasurementService) -> Void) {
        MeasurementQueue.shared.async { block(.shared) }
    }

    @objc func connectNative(_ call: CAPPluginCall) {
        guard let address = call.getString("deviceAddress"), !address.isEmpty else {
            return call.reject("deviceAddress required")
        }
        onService {
            if !address.isBlank { $0.connect(address) }
            call.resolve()
        }
    }

    @objc func getState(_ call: CAPPluginCall) {
        onService { service in
            var result: [String: Any] = [
                "connected": service.isBleConnected,
                "radiacodeTracking": service.isRadiacodeTracking,
                "gpsTracking": service.isGpsTracking,
                "liveShareActive": service.isLiveShareActive,
            ]
            result["deviceAddress"] = service.deviceAddress
            call.resolve(result)
        }
    }

    @objc func executeNative(_ call: CAPPluginCall) {
        guard let encoded = call.getString("payload") else { return call.reject("payload required (base64)") }
        guard let payload = Data(base64Encoded: encoded) else { return call.reject("payload is not valid base64") }
        onService { service in
            guard service.hasActiveMode else { return call.reject("no active radiacode service") }
            service.execute([UInt8](payload)) { result in
                switch result {
                case .success(let response): call.resolve(["response": Data(response).base64EncodedString()])
                case .failure(let error): call.reject(error.localizedDescription)
                }
            }
        }
    }

    @objc func disconnectNative(_ call: CAPPluginCall) {
        onService {
            $0.disconnect()
            call.resolve()
        }
    }

    @objc func startTrackRecording(_ call: CAPPluginCall) {
        guard let firecallId = call.getString("firecallId"), let layerId = call.getString("layerId"),
              let kind = call.getString("sampleRateKind") ?? call.getString("sampleRate") else {
            return call.reject("firecallId, layerId, and (sampleRate or sampleRateKind) required")
        }
        withSampleRate(call, kind) { rate in
            let config = TrackConfig(
                firecallId: firecallId, layerId: layerId, sampleRate: rate,
                deviceLabel: call.getString("deviceLabel", ""), creator: call.getString("creator", ""),
                firestoreDb: call.getString("firestoreDb", "")
            )
            self.onService {
                if !firecallId.isBlank && !layerId.isBlank { $0.startTrack(config) }
                call.resolve()
            }
        }
    }

    @objc func stopTrackRecording(_ call: CAPPluginCall) {
        onService {
            $0.stopTrack()
            call.resolve()
        }
    }

    @objc func startGpsTrack(_ call: CAPPluginCall) {
        guard let firecallId = call.getString("firecallId"), let lineId = call.getString("lineId") else {
            return call.reject("firecallId, lineId required")
        }
        withSampleRate(call, call.getString("sampleRateKind", "normal")) { rate in
            let config = GpsTrackConfig(
                firecallId: firecallId, lineId: lineId, sampleRate: rate,
                firestoreDb: call.getString("firestoreDb", ""), creator: call.getString("creator", "")
            )
            var initial: LatLng?
            if let lat = call.getDouble("initialLat"), let lng = call.getDouble("initialLng") {
                initial = LatLng(lat: lat, lng: lng)
            }
            self.onService {
                if !firecallId.isBlank && !lineId.isBlank { $0.startGpsTrack(config, initial: initial) }
                call.resolve()
            }
        }
    }

    @objc func stopGpsTrack(_ call: CAPPluginCall) {
        onService {
            $0.stopGpsTrack()
            call.resolve()
        }
    }

    @objc func startLiveShare(_ call: CAPPluginCall) {
        guard let firecallId = call.getString("firecallId"), !firecallId.isEmpty,
              let uid = call.getString("uid"), !uid.isEmpty,
              let intervalMs = call.getInt("intervalMs"), let distanceM = call.getDouble("distanceM") else {
            return call.reject("firecallId, uid, intervalMs, distanceM required")
        }
        let config = LiveLocationConfig(
            firecallId: firecallId, uid: uid, deviceId: call.getString("deviceId", ""),
            deviceLabel: call.getString("deviceLabel", ""), name: call.getString("name", ""),
            email: call.getString("email", "")
        )
        onService {
            if !firecallId.isBlank && !uid.isBlank {
                $0.startLiveShare(
                    config, intervalMs: Int64(intervalMs), distanceM: distanceM,
                    firecallName: call.getString("firecallName", ""), firestoreDb: call.getString("firestoreDb", "")
                )
            }
            call.resolve()
        }
    }

    @objc func stopLiveShare(_ call: CAPPluginCall) {
        onService {
            $0.stopLiveShare()
            call.resolve()
        }
    }

    @objc func updateLiveShareSettings(_ call: CAPPluginCall) {
        guard let intervalMs = call.getInt("intervalMs"), let distanceM = call.getDouble("distanceM") else {
            return call.reject("intervalMs and distanceM required")
        }
        onService {
            $0.updateLiveShare(intervalMs: Int64(intervalMs), distanceM: distanceM)
            call.resolve()
        }
    }

    private func withSampleRate(_ call: CAPPluginCall, _ kind: String, _ block: (SampleRate) -> Void) {
        do {
            block(try call.sampleRate(kind: kind))
        } catch {
            call.reject("\(error)")
        }
    }

    // MARK: Events

    private static func emit(_ event: String, _ data: [String: Any] = [:]) {
        DispatchQueue.main.async { active?.notifyListeners(event, data: data) }
    }

    static func emitDisconnectRequested() { emit("disconnectRequested") }

    static func emitStopRequested() { emit("stopRequested") }

    static func emitConnectionState(_ state: String) { emit("connectionState", ["state": state]) }

    static func emitMeasurement(_ m: MeasurementKit.Measurement) {
        var data: [String: Any] = [
            "timestampMs": m.timestampMs, "dosisleistungUSvH": m.dosisleistungUSvH, "cps": m.cps,
        ]
        data["doseUSv"] = m.doseUSv
        data["durationSec"] = m.durationSec
        data["temperatureC"] = m.temperatureC
        data["chargePct"] = m.chargePct
        data["dosisleistungErrPct"] = m.dosisleistungErrPct
        data["cpsErrPct"] = m.cpsErrPct
        emit("measurement", data)
    }

    static func emitMarkerWritten(_ r: MarkerWriteResult) {
        emit("markerWritten", [
            "docId": r.docId, "layerId": r.layerId, "lat": r.lat, "lng": r.lng, "timestampMs": r.timestampMs,
            "dosisleistungUSvH": r.dosisleistungUSvH, "cps": r.cps,
        ])
    }
}

extension String {
    var isBlank: Bool { allSatisfy(\.isWhitespace) }
}
