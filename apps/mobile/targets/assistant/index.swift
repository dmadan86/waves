// Waves App Intents for Siri, Spotlight and Shortcuts. Each one is a pure
// hand-off: it opens the app at a link the app already routes. Nothing here
// reads or changes the ledger, so Siri can never move money.

import AppIntents
import ExtensionFoundation

// The extension's entry point. Without @main the binary has no __swift5_entry
// section and App Store Connect rejects the build (ITMS-90896).
@main
struct WavesAssistantExtension: AppIntentsExtension {}

private let base = "https://app.wavs.co.in"

@available(iOS 18.0, *)
struct AddExpenseIntent: AppIntent {
    static let title: LocalizedStringResource = "Add an expense"
    static let description = IntentDescription("Open Waves ready to add an expense.")

    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "\(base)/capture")!))
    }
}

@available(iOS 18.0, *)
struct ShowBalancesIntent: AppIntent {
    static let title: LocalizedStringResource = "Show what I owe"
    static let description = IntentDescription("Open Waves to see who owes whom.")

    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "\(base)/friends")!))
    }
}

@available(iOS 18.0, *)
struct OpenSettleUpIntent: AppIntent {
    static let title: LocalizedStringResource = "Settle up"
    static let description = IntentDescription("Open Waves to settle up.")

    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "\(base)/settle-up")!))
    }
}

@available(iOS 18.0, *)
struct WavesShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AddExpenseIntent(),
            phrases: ["Add an expense in \(.applicationName)", "New expense in \(.applicationName)"],
            shortTitle: "Add an expense",
            systemImageName: "plus.circle.fill")
        AppShortcut(
            intent: ShowBalancesIntent(),
            phrases: ["What do I owe in \(.applicationName)", "Show balances in \(.applicationName)"],
            shortTitle: "Show what I owe",
            systemImageName: "arrow.left.arrow.right")
        AppShortcut(
            intent: OpenSettleUpIntent(),
            phrases: ["Settle up in \(.applicationName)", "Open settle up in \(.applicationName)"],
            shortTitle: "Settle up",
            systemImageName: "checkmark.circle.fill")
    }
}
