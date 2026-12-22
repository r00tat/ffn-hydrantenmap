import AppIntents
import HomeScreenKit
import SwiftUI
import WidgetKit

@main
struct EinsatzkarteWidgets: WidgetBundle {
    var body: some Widget {
        EinsatzWidget()
        QuickLaunchWidget()
        AtemschutzWidget()
        ZusagenWidget()
    }
}

struct EinsatzkarteWidgetsPackage: AppIntentsPackage {
    static var includedPackages: [any AppIntentsPackage.Type] { [HomeScreenKitPackage.self] }
}
