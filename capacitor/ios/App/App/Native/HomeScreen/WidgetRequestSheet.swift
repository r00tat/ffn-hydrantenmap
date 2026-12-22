import HomeScreenKit
import SwiftUI

/// State of one sheet: sends the request and shows the answer of the web app.
@MainActor
final class WidgetRequestModel: ObservableObject {
    @Published private(set) var busy = false
    @Published private(set) var message: String?
    @Published private(set) var saved = false
    var close: () -> Void = {}
    private var visible = true

    /// The result stays readable for a moment before the sheet closes.
    private static let closeDelay: Duration = .milliseconds(900)

    func send(_ request: WidgetActionRequest) {
        guard !busy, !saved else { return }
        busy = true
        message = nil
        Task {
            let result = await HomeScreenCoordinator.send(request)
            busy = false
            guard let result else { return close() }
            let text = HomeScreenCoordinator.text(of: result)
            guard visible else { return Toast.show(text) }
            message = text
            // After a failure nothing was saved, so trying again is allowed.
            guard result.ok else { return }
            saved = true
            try? await Task.sleep(for: Self.closeDelay)
            if visible { close() }
        }
    }

    func disappeared() { visible = false }
}

/// Reports the dismissal, also by swiping. `onDisappear` would already fire when
/// a sheet switches from one step to the next.
final class WidgetSheetController<Content: View>: UIHostingController<Content> {
    var onDismiss: () -> Void = {}

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed { onDismiss() }
    }
}

/// Frame of all sheets: title, content, answer, cancel and an optional button to save.
struct WidgetRequestSheet<Content: View>: View {
    struct Action {
        let title: String
        let perform: () -> Void
    }

    @ObservedObject var model: WidgetRequestModel
    let title: String
    var hint: String?
    var back: Action?
    var save: Action?
    @ViewBuilder let content: () -> Content

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(title).font(.headline)
                        if let hint, !hint.isEmpty { Text(hint).font(.subheadline).foregroundStyle(.secondary) }
                    }
                }
                .listRowBackground(Color.clear)
                if model.busy || model.message != nil {
                    Section {
                        if model.busy { ProgressView().frame(maxWidth: .infinity) }
                        if let message = model.message {
                            Text(message).foregroundStyle(model.saved ? Color.primary : Color.red)
                        }
                    }
                }
                content().disabled(model.busy || model.saved)
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(back?.title ?? WidgetText.cancel) {
                        if let back { back.perform() } else { model.close() }
                    }
                    .disabled(back != nil && model.busy)
                }
                if let save {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(save.title, action: save.perform).disabled(model.busy || model.saved)
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

struct FieldError: View {
    let text: String?

    var body: some View {
        if let text { Text(text).font(.footnote).foregroundStyle(.red) }
    }
}
