import CoreLocation
import Foundation
import MeasurementKit
import os

/// Holds the connection to the gas detector and the recording while the screen
/// is off, from the connect request until the user disconnects. Separate from
/// `BackgroundMeasurementService`: both devices can be connected at once.
///
/// All members belong on `MeasurementQueue.shared`.
final class GasDetectorService {
    static let shared = GasDetectorService()

    enum State: String {
        case connecting, connected, reconnecting, disconnected
    }

    /// Why the service gave up, see `GasDetectorFailure` in `gasdetector/types.ts`.
    enum Failure: String {
        case pairingFailed, noChannels, notFound
    }

    private static let locationOwner = "gasdetector"
    private static let pairedKey = "gasdetector.pairedDevice"
    private static let refreshInterval: TimeInterval = 2.5

    private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "GasDetector")
    private lazy var central = BleCentral(label: "at.ffnd.einsatzkarte.gasdetector.ble")
    private var link: Link?
    private var reconnect: DispatchWorkItem?
    private var policy = GasConnectionPolicy()
    private var recorder: GasTrackRecorder?
    private var lastFix: CLLocation?
    private var position: LatLng? { lastFix?.current(for: .measuringPoint)?.latLng }

    private(set) var state = State.disconnected
    private(set) var deviceAddress: String?
    private(set) var deviceName: String?
    private(set) var reading: GasReading?
    var trackLayerId: String? { recorder?.config.layerId }

    /// One connection attempt with its own worker, so the next attempt never
    /// waits for a pending pairing or read of the previous one.
    private final class Link {
        private let worker = DispatchQueue(label: "at.ffnd.einsatzkarte.gasdetector.worker", qos: .userInitiated)
        private var session: GasDetectorSession!

        init(
            central: BleCentral, identifier: UUID, pairedBefore: Bool,
            onReading: @escaping (Link, GasReading) -> Void, onLost: @escaping (Link, Error) -> Void
        ) {
            session = GasDetectorSession(
                central: central, identifier: identifier, worker: worker, pairedBefore: pairedBefore,
                onReading: { [weak self] reading in
                    MeasurementQueue.shared.async { if let self { onReading(self, reading) } }
                },
                onLost: { [weak self] error in
                    MeasurementQueue.shared.async { if let self { onLost(self, error) } }
                }
            )
            worker.async { [weak self, session = session!] in
                do {
                    try session.start()
                    self?.scheduleRefresh(onLost)
                } catch {
                    MeasurementQueue.shared.async { if let self { onLost(self, error) } }
                }
            }
        }

        func close() { session.close() }

        private func scheduleRefresh(_ onLost: @escaping (Link, Error) -> Void) {
            worker.asyncAfter(deadline: .now() + GasDetectorService.refreshInterval) { [weak self] in
                guard let self else { return }
                do {
                    try self.session.refreshSilentChannels()
                    self.scheduleRefresh(onLost)
                } catch {
                    MeasurementQueue.shared.async { onLost(self, error) }
                }
            }
        }
    }

    func connect(_ address: String, _ name: String) {
        if deviceAddress == address && link != nil {
            GasDetectorPlugin.emitState(state)
            return
        }
        if deviceAddress != address { stopTrack() }
        reconnect?.cancel()
        reconnect = nil
        link?.close()
        link = nil
        reading = nil
        deviceAddress = address
        deviceName = name
        policy.connecting()
        setState(.connecting)
        openLink(address)
    }

    func disconnectFromNotification() {
        giveUp(nil)
    }

    /// Trying again needs the user, so not at the next start either.
    private func giveUp(_ failure: Failure?) {
        WebPreferences.disableAutoConnect("gasdetector")
        shutDown(failure)
    }

    func startTrack(_ config: TrackConfig) {
        guard deviceAddress != nil else { return }
        recorder = GasTrackRecorder(config, FirestoreGasMarkerWriter(config.firestoreDb))
        policy.isRecording = true
        updateLocation()
        updateNotification()
        if let reading { recorder?.onReading(reading, position) }
    }

    func stopTrack() {
        guard recorder != nil else { return }
        recorder = nil
        policy.isRecording = false
        updateLocation()
        GasDetectorPlugin.emitTrackStopped()
        updateNotification()
    }

    /// Safe to call more than once.
    func shutDown(_ failure: Failure? = nil) {
        reconnect?.cancel()
        reconnect = nil
        link?.close()
        link = nil
        deviceAddress = nil
        deviceName = nil
        reading = nil
        stopTrack()
        if state != .disconnected { setState(.disconnected, failure) }
    }

    private func openLink(_ address: String) {
        guard let identifier = UUID(uuidString: address) else {
            log.warning("not a device id: \(address)")
            return shutDown()
        }
        link = Link(
            central: central, identifier: identifier,
            pairedBefore: isPairedBefore(address),
            // Late events of a closed link must not touch its successor.
            onReading: { [weak self] in if self?.link === $0 { self?.onReading($1) } },
            onLost: { [weak self] in if self?.link === $0 { self?.onLinkLost($1) } }
        )
    }

    private func isPairedBefore(_ address: String) -> Bool {
        UserDefaults.standard.string(forKey: Self.pairedKey) == address
    }

    private func onReading(_ newReading: GasReading) {
        reading = newReading
        // The session only reports complete readings, so the first one marks the
        // connection as established.
        if state != .connected {
            policy.connected()
            UserDefaults.standard.set(deviceAddress, forKey: Self.pairedKey)
            setState(.connected)
        }
        GasDetectorPlugin.emitReading(newReading)
        recorder?.onReading(newReading, position)
        updateNotification()
    }

    private func onLinkLost(_ error: Error) {
        log.warning("connection lost: \(String(describing: error))")
        if error is NoGasChannels && !policy.retriesWithoutChannels { return giveUp(.noChannels) }
        guard let address = deviceAddress else { return }
        let cause = (error as? PairingFailed)?.cause ?? error
        if (error is PairingFailed || BleError.isPairingError(cause)) && policy.givesUpAfterPairingFailure(
            pairingRemoved: BleError.isPairingRemoved(cause), pairedBefore: isPairedBefore(address)
        ) {
            // The next attempt starts with a new pairing.
            UserDefaults.standard.removeObject(forKey: Self.pairedKey)
            return giveUp(.pairingFailed)
        }
        guard let delayMs = policy.lost() else { return shutDown(.notFound) }
        link?.close()
        link = nil
        // An old value must not look like a current one.
        reading = nil
        setState(.reconnecting)
        let work = DispatchWorkItem { [weak self] in self?.openLink(address) }
        reconnect = work
        MeasurementQueue.shared.asyncAfter(deadline: .now() + .milliseconds(Int(delayMs)), execute: work)
    }

    private func setState(_ newState: State, _ failure: Failure? = nil) {
        state = newState
        GasDetectorPlugin.emitState(newState, failure)
        updateNotification()
    }

    /// The updates also keep the app awake with a locked screen. Without a
    /// recording only the notifications of the detector do that.
    private func updateLocation() {
        guard policy.needsLocation else {
            MeasurementLocation.shared.release(Self.locationOwner)
            lastFix = nil
            return
        }
        MeasurementLocation.shared.acquire(Self.locationOwner) { [weak self] in self?.lastFix = $0 }
    }

    private func updateNotification() {
        guard deviceAddress != nil else { return MeasurementNotifications.update(.gasDetector, nil) }
        let title: String
        if state != .connected {
            title = "Gasmessgerät – Verbindung wird hergestellt …"
        } else {
            title = recorder == nil ? "Gasmessgerät verbunden" : "Gasmessung wird aufgezeichnet"
        }
        var body = "Keine aktuellen Messwerte"
        if let status = reading?.withoutStaleValues(nowMs: WallClock.nowMs()).statusText() {
            body = status == "OK" ? MeasurementNotifications.Content.backgroundHint : status
        }
        MeasurementNotifications.update(.gasDetector, .init(
            title: title, body: body, actions: recorder == nil ? [.gasDisconnect] : [.gasDisconnect, .gasStopTrack]
        ))
    }
}
