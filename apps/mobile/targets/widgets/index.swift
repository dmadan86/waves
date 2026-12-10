// Waves home-screen widgets (iOS).
//
// Two launcher widgets on a dark card — the iOS twins of the Android widgets
// emitted by plugins/withWavesWidgets.js:
//
//   - Speak & Add: two equal tiles (Speak opens voice, Add opens quick add) and
//     a small vertical "Waves" label. Medium only: a small widget is ONE tap
//     target on iOS (its Links are ignored and every tap takes .widgetURL), so
//     as a small widget the mic opened quick add instead of voice.
//   - Speak: one mic circle that opens voice.
//
// Their labels are localised through Localizable.xcstrings (en, hi, ta, ar).
//
// Each region is a `Link` to a deep link the app already resolves through
// +native-intent.ts, so there is no timeline, no shared data, no App Group. The
// entry never changes and the timeline never reloads.

import AppIntents
import WidgetKit
import SwiftUI

// A single, unchanging entry — these widgets display nothing dynamic.
struct LauncherEntry: TimelineEntry {
    let date: Date
}

struct LauncherProvider: TimelineProvider {
    func placeholder(in context: Context) -> LauncherEntry { LauncherEntry(date: Date()) }

    func getSnapshot(in context: Context, completion: @escaping (LauncherEntry) -> Void) {
        completion(LauncherEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LauncherEntry>) -> Void) {
        // Never reloads: a launcher has nothing to refresh.
        completion(Timeline(entries: [LauncherEntry(date: Date())], policy: .never))
    }
}

// MARK: - Deep links (match plugins/withWavesWidgets.js)

// `src=widget` marks the tap as a widget's, so the draft it makes shows "Widget" in
// Review. The app accepts that exact value only; a link without it is untagged.
private enum Links {
    static let manual = URL(string: "waves:///capture?src=widget")!
    static let voice = URL(string: "waves:///voice?src=widget")!
}

// MARK: - Palette (packages/ui themes: the brand)

private func hex(_ value: UInt32, _ alpha: Double = 1) -> Color {
    Color(
        red: Double((value >> 16) & 0xFF) / 255,
        green: Double((value >> 8) & 0xFF) / 255,
        blue: Double(value & 0xFF) / 255,
        opacity: alpha
    )
}

/// The brand blue, in both schemes, like the app icon.
private let logoBlue = hex(0x0A66C2)

private extension View {
    // containerBackground is required on iOS 17+ for the widget to render on the
    // Home Screen; older systems fall back to a plain background.
    @ViewBuilder
    func widgetBackground(_ color: Color) -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { color }
        } else {
            background(color)
        }
    }
}

// MARK: - Scan control (iOS 18: lock screen, Control Center, Action button)

// Opens the receipt scanner at the same `/capture?scan=<nonce>` the app-icon Scan
// shortcut uses; from the lock screen iOS asks for Face ID first. OpenURLIntent only
// takes a universal link (not `waves://`), so this is the https path the AASA claims.
@available(iOS 18.0, *)
struct OpenScanIntent: AppIntent {
    static let title: LocalizedStringResource = "Scan a bill"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult & OpensIntent {
        let nonce = Int(Date().timeIntervalSince1970 * 1000)
        return .result(opensIntent: OpenURLIntent(URL(string: "https://app.wavs.co.in/capture?scan=\(nonce)&src=widget")!))
    }
}

@available(iOS 18.0, *)
struct WavesScanControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "WavesScan") {
            ControlWidgetButton(action: OpenScanIntent()) {
                Label("Scan a bill", systemImage: "doc.text.viewfinder")
            }
        }
        .displayName("Scan a bill")
        .description("Open the Waves receipt scanner.")
    }
}

// MARK: - Speak & Add

/// One of the two equal tiles: a 22pt glyph over a short label.
struct ActionTile: View {
    let systemImage: String
    let title: LocalizedStringKey
    let url: URL
    let fill: Color

    var body: some View {
        Link(destination: url) {
            VStack(spacing: 4) {
                Image(systemName: systemImage)
                    .font(.system(size: 22, weight: .semibold))
                Text(title)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(fill, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }
}

/// "Waves" reading bottom-to-top.
struct BrandColumn: View {
    let fontSize: CGFloat
    let width: CGFloat

    var body: some View {
        VStack(spacing: 3) {
            Text("Waves")
                .font(.system(size: fontSize, weight: .medium))
                .foregroundStyle(hex(0xA9AECF))
                .fixedSize()
                .rotationEffect(.degrees(-90))
                .frame(width: width, height: 40)
        }
        .accessibilityHidden(true)
    }
}

struct SpeakAddView: View {
    var body: some View {
        HStack(spacing: 6) {
            ActionTile(systemImage: "mic.fill", title: "Speak", url: Links.voice, fill: logoBlue)
            ActionTile(systemImage: "plus", title: "Add", url: Links.manual, fill: hex(0x2A2A47))
            BrandColumn(fontSize: 11, width: 14)
        }
        .widgetBackground(hex(0x16162A))
    }
}

struct WavesSpeakAddWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WavesSpeakAdd", provider: LauncherProvider()) { _ in
            SpeakAddView()
        }
        .configurationDisplayName("Speak & Add")
        .description("Speak or add an expense in one tap.")
        // Not .systemSmall: there the two tiles cannot be told apart (see the top).
        .supportedFamilies([.systemMedium])
    }
}

struct VoiceOnlyView: View {
    var body: some View {
        HStack(spacing: 2) {
            Link(destination: Links.voice) {
                Image(systemName: "mic.fill")
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 48, height: 48)
                    .background(logoBlue, in: Circle())
            }
            .accessibilityLabel("Speak")
            BrandColumn(fontSize: 9, width: 12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .widgetBackground(hex(0x16162A))
        .widgetURL(Links.voice)
    }
}

// iOS has no 1x1: systemSmall is the closest shape.
struct WavesVoiceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WavesVoice", provider: LauncherProvider()) { _ in
            VoiceOnlyView()
        }
        .configurationDisplayName("Speak")
        .description("Speak an expense in one tap.")
        .supportedFamilies([.systemSmall])
    }
}

@main
struct WavesWidgets: WidgetBundle {
    var body: some Widget {
        WavesSpeakAddWidget()
        WavesVoiceWidget()
        if #available(iOS 18.0, *) {
            WavesScanControl()
        }
    }
}
