import FirebaseFirestore
import MeasurementKit
import os

private let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "MeasurementStore")

private func database(_ name: String) -> Firestore {
    let name = name.trimmingCharacters(in: .whitespaces)
    return name.isEmpty || name == "(default)" ? Firestore.firestore() : Firestore.firestore(database: name)
}

/// Firestore answers on the main queue, the recorders live on the measurement
/// queue. Offline the answer only comes after the write reached the server.
private func finish(
    _ operation: String, onSuccess: @escaping () -> Void = {}, onFailure: @escaping (Error) -> Void = { _ in }
) -> (Error?) -> Void {
    { error in
        MeasurementQueue.shared.async {
            guard let error else { return onSuccess() }
            log.warning("\(operation) failed: \(error.localizedDescription)")
            onFailure(error)
        }
    }
}

final class FirestoreMarkerWriter: MarkerWriter {
    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func write(
        config: TrackConfig, measurement: MeasurementKit.Measurement, lat: Double, lng: Double,
        onSuccess: @escaping (MarkerWriteResult) -> Void, onFailure: @escaping (Error) -> Void
    ) {
        let doc = firestore.collection("call").document(config.firecallId).collection("item").document()
        let result = MarkerWriteResult(
            docId: doc.documentID, lat: lat, lng: lng, timestampMs: measurement.timestampMs,
            dosisleistungUSvH: measurement.dosisleistungUSvH, cps: measurement.cps, layerId: config.layerId
        )
        doc.setData(
            MarkerDocument.radiacode(config: config, measurement: measurement, lat: lat, lng: lng),
            completion: finish("marker write", onSuccess: { onSuccess(result) }, onFailure: onFailure)
        )
    }
}

final class FirestoreGasMarkerWriter: GasMarkerWriter {
    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func write(config: TrackConfig, reading: GasReading, position: LatLng) {
        firestore.collection("call").document(config.firecallId).collection("item").document().setData(
            MarkerDocument.gas(config: config, reading: reading, position: position),
            completion: finish("gas marker write")
        )
    }
}

/// Reads the line and writes it back with the new points. The native Firestore
/// has its own cache, so without network a line just created by the web app is
/// unknown here; reading it is then repeated until it works.
final class FirestoreLineUpdater: LineUpdater {
    private static let retryDelay: TimeInterval = 15
    /// The web app may not have uploaded the new line yet. Five minutes, then
    /// the recorder decides.
    private static let maxMissingReads = 20

    private let firestore: Firestore

    init(_ dbName: String) { firestore = database(dbName) }

    func append(
        firecallId: String, lineId: String, points: [LatLng],
        onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        let doc = firestore.collection("call").document(firecallId).collection("item").document(lineId)
        read(doc, missingReads: 0, onFailure: onFailure) { snapshot in
            let update = LineUpdate.compute(
                existingPositionsJson: snapshot.get("positions") as? String, appending: points
            )
            // The answer of the server may take hours. The write is in the
            // local queue already, and the next read includes it.
            doc.updateData(update.fields, completion: finish("line update"))
            onSuccess()
        }
    }

    /// Both callbacks run on the measurement queue: a long track takes a while
    /// to parse, which must not happen on main.
    private func read(
        _ doc: DocumentReference, missingReads: Int,
        onFailure: @escaping (Error) -> Void, onSuccess: @escaping (DocumentSnapshot) -> Void
    ) {
        doc.getDocument { snapshot, error in
            MeasurementQueue.shared.async {
                if let snapshot, snapshot.exists { return onSuccess(snapshot) }
                let error = error ?? NSError(
                    domain: FirestoreErrorDomain, code: FirestoreErrorCode.notFound.rawValue,
                    userInfo: [NSLocalizedDescriptionKey: "line does not exist"]
                )
                log.warning("line read failed: \(error.localizedDescription)")
                let offline = (error as NSError).domain == FirestoreErrorDomain
                    && (error as NSError).code == FirestoreErrorCode.unavailable.rawValue
                let missing = missingReads + (offline ? 0 : 1)
                guard missing < Self.maxMissingReads else { return onFailure(error) }
                MeasurementQueue.shared.asyncAfter(deadline: .now() + Self.retryDelay) {
                    self.read(doc, missingReads: missing, onFailure: onFailure, onSuccess: onSuccess)
                }
            }
        }
    }
}

final class FirestoreLiveLocationDocWriter: LiveLocationDocSink {
    private let firestore: Firestore
    private var legacyCleaned = false

    init(_ dbName: String) { firestore = database(dbName) }

    func writeSample(
        _ config: LiveLocationConfig, _ sample: LiveLocationSample,
        onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        var data = LiveLocationDocument.fields(config, sample)
        data["updatedAt"] = FieldValue.serverTimestamp()
        document(config, config.docId).setData(data, merge: true, completion: finish(
            "live location write",
            onSuccess: {
                if !self.legacyCleaned {
                    self.legacyCleaned = true
                    self.deleteLegacy(config)
                }
                onSuccess()
            },
            onFailure: onFailure
        ))
    }

    func deleteDoc(
        _ config: LiveLocationConfig, onSuccess: @escaping () -> Void, onFailure: @escaping (Error) -> Void
    ) {
        deleteLegacy(config)
        document(config, config.docId).delete(
            completion: finish("live location delete", onSuccess: onSuccess, onFailure: onFailure)
        )
    }

    private func deleteLegacy(_ config: LiveLocationConfig) {
        guard let id = config.legacyDocId else { return }
        document(config, id).delete(completion: finish("legacy live location delete"))
    }

    private func document(_ config: LiveLocationConfig, _ id: String) -> DocumentReference {
        firestore.collection("call").document(config.firecallId).collection("livelocation").document(id)
    }
}
