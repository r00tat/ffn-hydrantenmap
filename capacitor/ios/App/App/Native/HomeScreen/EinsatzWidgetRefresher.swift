import FirebaseAuth
import FirebaseCore
import FirebaseFirestore
import HomeScreenKit
import os

/// Reads the latest firecall from Firestore while no page is open, with the
/// query of `useLastFirecall` (src/hooks/useFirecall.ts). A firecall guest
/// (claim `firecall`) only reads that one firecall.
///
/// Needs the native sign-in, which exists only after a Google login. Without it
/// the state passed last by the open app stays.
enum EinsatzWidgetRefresher {
    private static let log = Logger(subsystem: "at.ffnd.einsatzkarte", category: "einsatz-widget")

    /// Firestore allows at most 30 values in an `in` filter.
    private static let maxGroups = 30

    /// Offline, Firestore waits far longer than a background task may last.
    private static let timeout: Duration = .seconds(9)

    /// Returns after the timeout at the latest; an answer that arrives later is still stored.
    static func refresh() async {
        let (stream, continuation) = AsyncStream.makeStream(of: Void.self)
        Task {
            await fetch()
            continuation.finish()
        }
        Task {
            try? await Task.sleep(for: timeout)
            continuation.finish()
        }
        for await _ in stream {}
    }

    private static func fetch() async {
        let store = EinsatzWidgetStore()
        guard FirebaseApp.app() != nil, let database = store.firestoreDb, let user = Auth.auth().currentUser else {
            log.info("refresh skipped: not signed in natively or no state yet")
            return
        }
        let calls = (database.isEmpty || database == "(default)" ? Firestore.firestore() : Firestore.firestore(database: database))
            .collection("call")
        do {
            let claims = try await user.getIDTokenResult(forcingRefresh: false).claims
            let groups = (claims["groups"] as? [Any])?.compactMap { $0 as? String } ?? []
            var document: DocumentSnapshot?
            if !groups.isEmpty {
                document = try await calls
                    .whereField("deleted", isEqualTo: false)
                    .whereField("group", in: Array(groups.prefix(maxGroups)))
                    .order(by: "date", descending: true)
                    .limit(to: 1)
                    .getDocuments().documents.first
            } else if let guest = claims["firecall"] as? String, !guest.isEmpty {
                document = try await calls.document(guest).getDocument()
            }
            guard let document, let fields = document.data() else { return }
            store.save(EinsatzWidgetData(
                id: document.documentID,
                name: fields["name"] as? String ?? "",
                art: fields["art"] as? String ?? "einsatz",
                description: fields["description"] as? String ?? "",
                dateMs: FirecallTimeParser.parse(fields["date"] as? String),
                abrueckenMs: FirecallTimeParser.parse(fields["abruecken"] as? String),
                updatedAtMs: Date().ms
            ))
            HomeScreenPlugin.reload(WidgetKind.einsatz)
        } catch {
            log.notice("refresh failed, keeping the last state: \(error.localizedDescription, privacy: .public)")
        }
    }
}
