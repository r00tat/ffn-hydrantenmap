// swift-tools-version: 5.9
import PackageDescription

/// Platform-neutral logic of the iOS app. macOS is listed so that
/// `swift test` runs on a Mac without a simulator.
let package = Package(
    name: "EinsatzkarteKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "AppShellKit", targets: ["AppShellKit"]),
        .library(name: "MeasurementKit", targets: ["MeasurementKit"]),
        .library(name: "HomeScreenKit", targets: ["HomeScreenKit"]),
    ],
    targets: [
        .target(name: "AppShellKit"),
        .target(name: "MeasurementKit"),
        .target(name: "HomeScreenKit"),
        .testTarget(name: "AppShellKitTests", dependencies: ["AppShellKit"]),
        .testTarget(name: "MeasurementKitTests", dependencies: ["MeasurementKit"]),
        .testTarget(name: "HomeScreenKitTests", dependencies: ["HomeScreenKit"]),
    ]
)
