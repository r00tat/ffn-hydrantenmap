import CoreLocation
import MeasurementKit
import os

/// Radiacode connection, Radiacode and GPS recording and the live location.
/// Counterpart of `RadiacodeForegroundService.kt`: works while the screen is
/// locked, as long as at least one mode is active.
///
/// All members belong on `MeasurementQueue.shared`. Connecting, polling and
/// `execute` block and run on their own queues.
final class BackgroundMeasurementService {
    static let shared = BackgroundMeasurementService()

    private enum Timing {
        /// Reading faster than this makes the device stop sending rare records
        /// (dose, battery, temperature).
        static let pollInterval: TimeInterval = 2
        /// Far below the default of the transport, so a half-dead link shows early.
        static let pollTimeoutMs: Int64 = 2_500
        static let maxConsecutiveTimeouts = 2
        static let reconnectBackoff: [TimeInterval] = [1.5, 5, 15, 30]
        static let rareBootstrapTimeoutMs: Int64 = 30_000
        static let liveHeartbeat: TimeInterval = 5
    }

    /// One connection attempt and the session that comes out of it. A new one
    /// per attempt, so late results of an old one can be told apart.
    private final class Attempt {
        let io: CoreBluetoothBleIo
        var transport: BluetoothTransport?
        var radiaCode: RadiaCode?
        var poll: DispatchSourceTimer?
        var readyMs: Int64 = 0
        var rareSeen = false
        var consecutiveTimeouts = 0

        init(_ io: CoreBluetoothBleIo) { self.io = io }

        func close() {
            poll?.cancel()
            poll = nil
            radiaCode?.close()
            io.abort()
        }
    }

    private static let locationOwner = "background"
    private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "RadiacodeBg")
    private let state = MeasurementQueue.shared
    private let connectQueue = DispatchQueue(label: "at.ffnd.einsatzkarte.radiacode.connect", qos: .userInitiated)
    private let pollQueue = DispatchQueue(label: "at.ffnd.einsatzkarte.radiacode.poll", qos: .userInitiated)
    private let executeQueue = DispatchQueue(
        label: "at.ffnd.einsatzkarte.radiacode.execute", qos: .userInitiated, attributes: .concurrent
    )
    private lazy var central = BleCentral(label: "at.ffnd.einsatzkarte.radiacode.ble")

    /// Set from the connect request until the user disconnects.
    private(set) var deviceAddress: String?
    private var attempt: Attempt?
    private var reconnect: DispatchWorkItem?
    private var reconnectAttempt = 0
    /// If the device was switched on only after connecting, it never sends rare
    /// records on that connection. One fresh connection fixes it; if not, a
    /// loop would be worse than a missing battery level.
    private var rareBootstrapAttempted = false

    // Rare values do not come with every reading. Valid for one session only.
    private var cachedDoseUSv: Double?
    private var cachedDurationSec: Int?
    private var cachedTemperatureC: Double?
    private var cachedChargePct: Double?

    private var trackRecorder: TrackRecorder?
    private var gpsTrackRecorder: GpsTrackRecorder?
    private var livePusher: LiveLocationPusher?
    private var liveFirecallName = ""
    private var liveHeartbeat: DispatchSourceTimer?
    private var lastFix: CLLocation?

    var isBleConnected: Bool { attempt?.radiaCode != nil }
    var isRadiacodeTracking: Bool { trackRecorder != nil }
    var isGpsTracking: Bool { gpsTrackRecorder != nil }
    var isLiveShareActive: Bool { livePusher != nil }
    /// Counts from the connect request on, not only once the device answered.
    var hasActiveMode: Bool {
        deviceAddress != nil || isRadiacodeTracking || isGpsTracking || isLiveShareActive
    }

    // MARK: Radiacode connection

    func connect(_ address: String) {
        if deviceAddress == address, let attempt {
            // Already connected or connecting. Tell a reloaded page.
            RadiacodeNotificationPlugin.emitConnectionState(attempt.radiaCode == nil ? "reconnecting" : "connected")
            return
        }
        // Also while reconnecting: values and recording belong to the old device.
        if deviceAddress != nil && deviceAddress != address { teardownSession() }
        openSession(address)
    }

    func disconnect() {
        teardownSession()
        modeChanged()
    }

    func disconnectFromNotification() {
        WebPreferences.disableAutoConnect("radiacode")
        RadiacodeNotificationPlugin.emitDisconnectRequested()
        disconnect()
    }

    /// Sends one framed request of the web app over the open connection.
    /// `completion` runs on a worker queue.
    func execute(_ request: [UInt8], _ completion: @escaping (Result<[UInt8], Error>) -> Void) {
        guard let transport = attempt?.transport, isBleConnected else {
            return completion(.failure(BleError.unavailable("No active BLE session")))
        }
        executeQueue.async { completion(Result { try transport.execute(request).remaining() }) }
    }

    private func openSession(_ address: String) {
        reconnect?.cancel()
        reconnect = nil
        deviceAddress = address
        RadiacodeNotificationPlugin.emitConnectionState("reconnecting")
        startLocation()

        let attempt = Attempt(CoreBluetoothBleIo(central: central, deviceAddress: address))
        self.attempt = attempt
        modeChanged()
        connectQueue.async { [state, log] in
            let result = Result {
                let transport = try BluetoothTransport(attempt.io)
                return (transport, try RadiaCode(transport))
            }
            state.async {
                switch result {
                case .success(let (transport, radiaCode)):
                    guard self.attempt === attempt else { return radiaCode.close() }
                    self.sessionReady(attempt, transport, radiaCode)
                case .failure(let error):
                    guard self.attempt === attempt else { return }
                    log.warning("connect failed: \(String(describing: error))")
                    self.connectionLost()
                }
            }
        }
    }

    private func sessionReady(_ attempt: Attempt, _ transport: BluetoothTransport, _ radiaCode: RadiaCode) {
        attempt.transport = transport
        attempt.radiaCode = radiaCode
        attempt.readyMs = WallClock.nowMs()
        reconnectAttempt = 0
        RadiacodeNotificationPlugin.emitConnectionState("connected")
        modeChanged()

        let timer = DispatchSource.makeTimerSource(queue: pollQueue)
        timer.schedule(deadline: .now() + 0.1, repeating: Timing.pollInterval)
        timer.setEventHandler { [weak self, weak attempt] in
            let result = Result { try radiaCode.dataBuf(timeoutMs: Timing.pollTimeoutMs) }
            self?.state.async {
                guard let self, let attempt, self.attempt === attempt else { return }
                self.polled(attempt, result)
            }
        }
        attempt.poll = timer
        timer.resume()
    }

    private func polled(_ attempt: Attempt, _ result: Result<[DataBufRecord], Error>) {
        switch result {
        case .success(let records):
            attempt.consecutiveTimeouts = 0
            if let measurement = MeasurementMapper.map(records) {
                if measurement.doseUSv != nil { attempt.rareSeen = true }
                received(measurement)
            }
            bootstrapRareStream(attempt)
        case .failure(let error):
            log.warning("poll failed: \(String(describing: error))")
            if error is ConnectionClosed {
                connectionLost()
            } else if error is TransportTimeout {
                // The device can drop the link without the phone noticing.
                attempt.consecutiveTimeouts += 1
                if attempt.consecutiveTimeouts >= Timing.maxConsecutiveTimeouts { connectionLost() }
            }
        }
    }

    private func bootstrapRareStream(_ attempt: Attempt) {
        guard !attempt.rareSeen, !rareBootstrapAttempted,
              WallClock.nowMs() - attempt.readyMs >= Timing.rareBootstrapTimeoutMs else { return }
        rareBootstrapAttempted = true
        log.warning("no rare records, forcing a fresh connection")
        connectionLost()
    }

    private func received(_ m: MeasurementKit.Measurement) {
        cachedDoseUSv = m.doseUSv ?? cachedDoseUSv
        cachedDurationSec = m.durationSec ?? cachedDurationSec
        cachedTemperatureC = m.temperatureC ?? cachedTemperatureC
        cachedChargePct = m.chargePct ?? cachedChargePct

        RadiacodeNotificationPlugin.emitMeasurement(MeasurementKit.Measurement(
            timestampMs: m.timestampMs, dosisleistungUSvH: m.dosisleistungUSvH, cps: m.cps,
            doseUSv: cachedDoseUSv, durationSec: cachedDurationSec,
            temperatureC: cachedTemperatureC, chargePct: cachedChargePct,
            dosisleistungErrPct: m.dosisleistungErrPct, cpsErrPct: m.cpsErrPct
        ))
        trackRecorder?.onMeasurement(m, lastFix?.current(for: .measuringPoint)?.latLng)
    }

    /// Ends the current attempt and tries again until the user disconnects.
    private func connectionLost() {
        attempt?.close()
        attempt = nil
        RadiacodeNotificationPlugin.emitConnectionState("disconnected")
        modeChanged()
        guard let address = deviceAddress else { return }

        let delay = Timing.reconnectBackoff[min(reconnectAttempt, Timing.reconnectBackoff.count - 1)]
        reconnectAttempt += 1
        let work = DispatchWorkItem { [weak self] in self?.openSession(address) }
        reconnect = work
        state.asyncAfter(deadline: .now() + delay, execute: work)
    }

    /// Also ends the Radiacode recording. The location stays on for the others.
    private func teardownSession() {
        reconnect?.cancel()
        reconnect = nil
        trackRecorder?.stop()
        trackRecorder = nil
        attempt?.close()
        attempt = nil
        deviceAddress = nil
        reconnectAttempt = 0
        rareBootstrapAttempted = false
        cachedDoseUSv = nil
        cachedDurationSec = nil
        cachedTemperatureC = nil
        cachedChargePct = nil
    }

    // MARK: Recordings

    func startTrack(_ config: TrackConfig) {
        trackRecorder?.stop()
        trackRecorder = TrackRecorder(
            config: config, writer: FirestoreMarkerWriter(config.firestoreDb),
            onWriteSuccess: RadiacodeNotificationPlugin.emitMarkerWritten
        )
        startLocation()
        modeChanged()
    }

    func stopTrack() {
        trackRecorder?.stop()
        trackRecorder = nil
        modeChanged()
    }

    func startGpsTrack(_ config: GpsTrackConfig, initial: LatLng?) {
        gpsTrackRecorder?.stop()
        let recorder = GpsTrackRecorder(config, FirestoreLineUpdater(config.firestoreDb))
        gpsTrackRecorder = recorder
        startLocation()
        if let initial { recorder.onLocation(initial.lat, initial.lng) }
        modeChanged()
    }

    func stopGpsTrack() {
        gpsTrackRecorder?.stop()
        gpsTrackRecorder = nil
        modeChanged()
    }

    /// The page follows through `stopRequested`. It may be asleep while the app
    /// is in the background, so the recording is ended here in any case; the
    /// stop calls of the page then find nothing left to do.
    func stopTracksFromNotification() {
        RadiacodeNotificationPlugin.emitStopRequested()
        trackRecorder?.stop()
        trackRecorder = nil
        stopGpsTrack()
    }

    // MARK: Live location

    func startLiveShare(
        _ config: LiveLocationConfig, intervalMs: Int64, distanceM: Double, firecallName: String, firestoreDb: String
    ) {
        endLivePusher()
        let pusher = LiveLocationPusher(
            config, FirestoreLiveLocationDocWriter(firestoreDb), intervalMs: intervalMs, distanceM: distanceM
        )
        livePusher = pusher
        liveFirecallName = firecallName
        startLocation()
        if let lastFix = lastFix?.current(for: .liveLocation) { pusher.onLocation(lastFix.liveSample) }

        // Core Location is no clock: a phone lying still may get no updates, and
        // the others would see the marker vanish after a few minutes.
        let timer = DispatchSource.makeTimerSource(queue: state)
        timer.schedule(deadline: .now() + Timing.liveHeartbeat, repeating: Timing.liveHeartbeat)
        timer.setEventHandler { [weak self] in
            guard let self, let fix = self.lastFix?.current(for: .liveLocation) else { return }
            self.livePusher?.onLocation(fix.liveSample)
        }
        liveHeartbeat = timer
        timer.resume()
        modeChanged()
    }

    func stopLiveShare() {
        endLivePusher()
        modeChanged()
    }

    func updateLiveShare(intervalMs: Int64, distanceM: Double) {
        guard intervalMs > 0, distanceM >= 0 else {
            log.warning("live share settings rejected: \(intervalMs) ms, \(distanceM) m")
            return
        }
        livePusher?.updateSettings(intervalMs: intervalMs, distanceM: distanceM)
    }

    private func endLivePusher(completion: @escaping () -> Void = {}) {
        liveHeartbeat?.cancel()
        liveHeartbeat = nil
        liveFirecallName = ""
        guard let pusher = livePusher else { return completion() }
        livePusher = nil
        pusher.stop()
        pusher.deleteDoc(completion: completion)
    }

    // MARK: Common

    /// `completion` runs once the live location is deleted.
    func shutDown(completion: @escaping () -> Void) {
        teardownSession()
        gpsTrackRecorder?.stop()
        gpsTrackRecorder = nil
        endLivePusher(completion: completion)
        modeChanged()
    }

    private func startLocation() {
        MeasurementLocation.shared.acquire(Self.locationOwner) { [weak self] fix in
            guard let self else { return }
            self.lastFix = fix
            self.gpsTrackRecorder?.onLocation(fix.coordinate.latitude, fix.coordinate.longitude)
            self.livePusher?.onLocation(fix.liveSample)
        }
    }

    /// Updates the notification; without any mode left the service goes idle.
    private func modeChanged() {
        guard hasActiveMode else {
            MeasurementLocation.shared.release(Self.locationOwner)
            lastFix = nil
            MeasurementNotifications.update(.background, nil)
            return
        }
        var actions: [MeasurementNotifications.Action] = []
        if isBleConnected {
            actions.append(.disconnect)
        } else if deviceAddress != nil {
            actions.append(.cancelConnect)
        }
        if isGpsTracking || isRadiacodeTracking { actions.append(.stopTrack) }
        MeasurementNotifications.update(.background, .init(
            title: notificationTitle, body: MeasurementNotifications.Content.backgroundHint, actions: actions
        ))
    }

    private var notificationTitle: String {
        if deviceAddress != nil {
            if !isBleConnected { return "Radiacode – Verbindung wird hergestellt …" }
            if isGpsTracking { return "Radiacode + GPS-Aufzeichnung" }
            return isRadiacodeTracking ? "Strahlenmessung läuft" : "Radiacode verbunden"
        }
        guard isLiveShareActive else { return "GPS-Aufzeichnung läuft" }
        let title = isGpsTracking || isRadiacodeTracking
            ? "Standort wird aufgezeichnet & geteilt" : "Live-Standort wird geteilt"
        return liveFirecallName.isEmpty ? title : "\(title) — \(liveFirecallName)"
    }
}
