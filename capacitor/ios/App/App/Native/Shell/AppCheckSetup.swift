import FirebaseAppCheck
import FirebaseCore

/// App Check for the native Firestore writes and widgets. App Attest needs a
/// real device and a paid developer account; debug builds and the simulator use
/// the debug provider, whose token has to be registered in the Firebase console.
final class EinsatzkarteAppCheckFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? {
        #if DEBUG || targetEnvironment(simulator)
        return AppCheckDebugProvider(app: app)
        #else
        return AppAttestProvider(app: app)
        #endif
    }
}
