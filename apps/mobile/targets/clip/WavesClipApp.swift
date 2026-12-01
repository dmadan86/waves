import SwiftUI

@main
struct WavesClipApp: App {
    @StateObject private var model = ClipModel()
    @State private var started = false

    var body: some Scene {
        WindowGroup {
            ClipView(model: model)
                // The invocation URL arrives as a browsing-web activity.
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    // Always honoured, even after the fallback below: a late URL beats "no token".
                    started = true
                    Task { await model.start(url: activity.webpageURL) }
                }
                .task {
                    // No activity within a beat: relaunched from the App Switcher, or iOS dropped the URL.
                    try? await Task.sleep(nanoseconds: 400_000_000)
                    guard !started else { return }
                    started = true
                    await model.start(url: nil)
                }
        }
    }
}
