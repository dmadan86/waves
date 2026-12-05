import SwiftUI

// Waves watch UI — Home, Quick-add, Voice, Recent.
// Brand purple accent; glanceable rows; Digital-Crown scroll on the list.
// UNVERIFIED: authored without Xcode.

/// Waves brand blue (#0A66C2) for filled buttons; a lighter tint of it for text and icons on black.
private let brand = Color(red: 0.039, green: 0.400, blue: 0.761)
private let accent = Color(red: 0.353, green: 0.663, blue: 0.961)

struct HomeView: View {
  @EnvironmentObject var relay: WatchRelay
  /// The last dictated expense sent from Home, shown under the button as a receipt.
  @State private var sent: String?

  private var speakLabel: some View {
    Label("Speak an expense", systemImage: "mic.fill")
      .font(.headline)
      .foregroundStyle(.white)
      .frame(maxWidth: .infinity, alignment: .center)
      .padding(.vertical, 6)
  }

  var body: some View {
    NavigationStack {
      List {
        // The main action as one big brand-blue button at the top, like To Do's "Add a task".
        // Free: the watch's own dictation (works with Waves closed on the phone). Pro: recorded audio.
        Group {
          if relay.audioVoice {
            NavigationLink { VoiceView() } label: { speakLabel }
          } else {
            // One tap straight into the system dictation; what comes back is sent as is
            // and lands in Review on the phone, where a misheard amount can be fixed.
            TextFieldLink(prompt: Text("Say what you spent")) { speakLabel } onSubmit: { spoken in
              let text = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
              guard !text.isEmpty else { return }
              relay.voiceAdd(text)
              sent = relay.lastSendFailed ? nil : text
            }
          }
        }
        .listRowBackground(RoundedRectangle(cornerRadius: 14).fill(brand))
        if let sent, !relay.lastSendFailed {
          Label { Text("Sent: \(sent)").font(.footnote) } icon: {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
          }
        }
        NavigationLink(destination: QuickAddView()) {
          Label { Text("Quick add") } icon: { Image(systemName: "plus.circle").foregroundStyle(accent) }
        }
        NavigationLink(destination: RecentView()) {
          Label { Text("Recent") } icon: { Image(systemName: "clock").foregroundStyle(accent) }
        }

        // The one place a dropped intent can be seen. Quick-add and Speak both
        // dismiss the moment they send, and the phone's `ack` never arrives when
        // the message itself did not, so without this row an expense entered
        // here could vanish with nothing to show for it.
        // Queued on the wrist, not lost: says how many so "Sent" is never the whole story.
        if relay.waiting > 0 {
          Label {
            Text(relay.waiting == 1 ? "1 expense waiting for your phone" : "\(relay.waiting) expenses waiting for your phone")
              .font(.caption2)
          } icon: {
            Image(systemName: "clock.arrow.circlepath")
          }
          .foregroundStyle(.secondary)
        }
        if relay.lastSendFailed {
          Label {
            Text("Last expense didn't reach your phone. Open Waves there and try again.")
              .font(.caption2)
          } icon: {
            Image(systemName: "exclamationmark.triangle.fill")
          }
          .foregroundStyle(.orange)
        }
        // The phone got the expense but refused it (an `ack` with ok: false).
        if relay.lastAckOk == false {
          Label {
            Text("Your phone couldn't add the last expense. Open Waves there to check.")
              .font(.caption2)
          } icon: {
            Image(systemName: "exclamationmark.triangle.fill")
          }
          .foregroundStyle(.orange)
        }
      }
      .tint(brand)
      .navigationTitle("Waves")
      .onAppear { relay.requestRecent() }
    }
  }
}

struct RecentView: View {
  @EnvironmentObject var relay: WatchRelay

  var body: some View {
    Group {
      if relay.recent.isEmpty {
        VStack(spacing: 6) {
          Image(systemName: "clock").font(.title3).foregroundStyle(.secondary)
          Text("Nothing yet").font(.footnote).foregroundStyle(.secondary)
        }
      } else {
        List(relay.recent) { item in
          VStack(alignment: .leading, spacing: 2) {
            HStack {
              Text(item.title).font(.body).lineLimit(1)
              Spacer()
              Text(item.amountText).font(.body).bold()
            }
            Text("\(item.subtitle) · \(item.whenText)")
              .font(.caption2)
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
        }
      }
    }
    .navigationTitle("Recent")
    .onAppear { relay.requestRecent() }
  }
}

struct QuickAddView: View {
  @EnvironmentObject var relay: WatchRelay
  @Environment(\.dismiss) private var dismiss
  @State private var amount: Double = 0
  /// The amount just sent: the screen then says what happened instead of closing silently.
  @State private var sent: Int? = nil
  @State private var waited = false

  private let maxAmount: Double = 1_000_000

  private func bump(_ delta: Double) {
    amount = min(max(amount + delta, 0), maxAmount)
  }

  var body: some View {
    if let sent {
      ScrollView {
        VStack(spacing: 6) {
          if relay.lastAckOk == true {
            Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(accent)
            Text("Added \(sentNote.isEmpty ? "" : sentNote + " ")\(sent)").font(.footnote)
            Text("It's in Review on your phone").font(.caption2).foregroundStyle(.secondary)
              .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
          } else if relay.lastAckOk == false || relay.lastSendFailed {
            Image(systemName: "exclamationmark.triangle.fill").font(.title2).foregroundStyle(accent)
            Text("Couldn't add it").font(.footnote)
          } else if waited {
            Image(systemName: "iphone.radiowaves.left.and.right").font(.title2).foregroundStyle(accent)
            Text("Sent to your phone").font(.footnote)
            Text("Open Waves on your iPhone to add it").font(.caption2).foregroundStyle(.secondary)
              .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
          } else {
            ProgressView()
            Text("Sending…").font(.footnote)
          }
          Button("Done") { dismiss() }.buttonStyle(.bordered)
        }
        .padding(.horizontal, 4)
      }
      .navigationTitle("Quick add")
      .task {
        // No answer in 8s: the phone app is not running, so the amount waits there.
        try? await Task.sleep(nanoseconds: 8_000_000_000)
        waited = true
      }
    } else {
      entry
    }
  }

  /// Quick add is one flow: repeat a recent spend, or pick a category and then an amount.
  private enum Step { case pick, category, amount }
  @State private var step: Step? = nil
  @State private var category: QuickCategory? = nil
  @State private var sentNote = ""

  /// Recent expenses that can be added again in one tap, newest first, no duplicates.
  private var repeats: [RecentItem] {
    var seen = Set<String>()
    return relay.recent.filter {
      guard $0.repeatAmount != nil else { return false }
      return seen.insert("\($0.repeatNote)|\($0.repeatAmount!)").inserted
    }.prefix(4).map { $0 }
  }

  private func add(amount: Int, currency: String?, note: String, category: String?) {
    // A second tap before the confirmation replaces the list must not add twice.
    guard sent == nil else { return }
    // Whole units; the phone converts to the currency's minor units.
    relay.quickAdd(amount: amount, currency: currency, note: note, category: category)
    sentNote = note
    sent = amount
  }

  private var entry: some View {
    let current = step ?? (repeats.isEmpty ? .category : .pick)
    return Group {
      switch current {
      case .pick: pickStep
      case .category: categoryStep
      case .amount: amountStep
      }
    }
    .toolbar {
      if current != .pick && !repeats.isEmpty || current == .amount {
        ToolbarItem(placement: .topBarLeading) {
          Button { step = current == .amount ? .category : .pick } label: {
            Image(systemName: "chevron.left")
          }
          .accessibilityLabel("Back")
        }
      }
    }
  }

  private var pickStep: some View {
    List {
      ForEach(repeats) { item in
        Button {
          add(amount: Int(item.repeatAmount!) ?? 0, currency: item.repeatCurrency,
              note: item.repeatNote, category: item.repeatCategory)
        } label: {
          HStack {
            Text(QuickCategory(rawValue: item.repeatCategory ?? "")?.emoji ?? "🧾")
            Text(item.repeatNote).lineLimit(1)
            Spacer(minLength: 4)
            Text(item.repeatAmount!).fontWeight(.semibold).monospacedDigit()
          }
        }
        .accessibilityLabel("Add \(item.repeatNote) \(item.repeatAmount!) again")
      }
      Button { step = .category } label: {
        Label("New amount", systemImage: "plus")
          .font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity)
      }
      .listRowBackground(RoundedRectangle(cornerRadius: 14).fill(brand))
    }
    .navigationTitle("Quick add")
  }

  private var categoryStep: some View {
    ScrollView {
      LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 6) {
        ForEach(QuickCategory.allCases, id: \.self) { c in
          Button { category = c; step = .amount } label: {
            VStack(spacing: 2) {
              Text(c.emoji).font(.title3)
              Text(c.label).font(.caption2).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 52)
          }
          .buttonStyle(.bordered)
        }
      }
      Button("Skip") { category = nil; step = .amount }
        .buttonStyle(.bordered).padding(.top, 4)
    }
    .navigationTitle("What for?")
  }

  private var amountStep: some View {
    ScrollView {
      VStack(spacing: 6) {
        VStack(spacing: 0) {
          Text("\(relay.currency.map { $0 + " " } ?? "")\(Int(amount))")
            .font(.system(size: 34, weight: .bold)).monospacedDigit()
            .minimumScaleFactor(0.5).lineLimit(1)
          Text("Turn the crown to change").font(.caption2).foregroundStyle(.secondary)
        }
        .focusable(true)
        .digitalCrownRotation($amount, from: 0, through: maxAmount, by: 1, sensitivity: .medium)
        // VoiceOver: swipe up/down to change by 1, as the crown would.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Amount")
        .accessibilityValue("\(Int(amount)) \(relay.currency ?? "")")
        .accessibilityAdjustableAction { direction in
          switch direction {
          case .increment: bump(1)
          case .decrement: bump(-1)
          @unknown default: break
          }
        }
        HStack(spacing: 4) {
          ForEach([50, 100, 250, 500], id: \.self) { preset in
            Button { amount = Double(preset) } label: {
              Text("\(preset)").font(.caption2).frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(Int(amount) == preset ? brand : nil)
          }
        }
        Button {
          add(amount: Int(amount), currency: relay.currency,
              note: category?.label ?? "", category: category?.rawValue)
        } label: {
          Text(amount > 0 ? "Add \(Int(amount))" : "Add").frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .tint(brand)
        .disabled(amount <= 0)
      }
      .padding(.horizontal, 4)
    }
    .navigationTitle(category.map { "\($0.emoji) \($0.label)" } ?? "How much?")
  }
}

/// The four categories Quick add offers; raw values are the app's built-in category keys.
enum QuickCategory: String, CaseIterable {
  case food, groceries, travel, shopping
  var label: String {
    switch self {
    case .food: return "Food"
    case .groceries: return "Groceries"
    case .travel: return "Travel"
    case .shopping: return "Shopping"
    }
  }
  var emoji: String {
    switch self {
    case .food: return "🍽"
    case .groceries: return "🛒"
    case .travel: return "🚕"
    case .shopping: return "🛍"
    }
  }
}

struct VoiceView: View {
  @EnvironmentObject var relay: WatchRelay
  @Environment(\.dismiss) private var dismiss
  @StateObject private var recorder = VoiceRecorder()
  @State private var startedOnce = false

  var body: some View {
    VStack(spacing: 8) {
      switch relay.voiceOutcome {
      case .idle:
        recordingBody
      case .sending:
        status(icon: "paperplane.fill", text: "Sending…", detail: nil, spinner: true)
      case .queued:
        status(
          icon: "iphone.radiowaves.left.and.right",
          text: "Queued",
          detail: "Your phone will add it when Waves opens there",
          spinner: false)
      case .added(let text):
        status(icon: "checkmark.circle.fill", text: "Added \(text)", detail: nil, spinner: false)
      case .review:
        status(icon: "tray.and.arrow.down.fill", text: "Saved for review", detail: "Check it on your phone", spinner: false)
      case .failed(let text):
        status(icon: "exclamationmark.triangle.fill", text: text, detail: nil, spinner: false)
      }
    }
    .padding(.horizontal, 4)
    .navigationTitle("Speak")
    .onAppear {
      relay.resetVoiceOutcome()
      recorder.onFinished = { url, ms in relay.sendClip(url, durationMs: ms) }
      // One tap on Speak is the whole gesture: recording starts here.
      if relay.voiceOutcome == .idle && !startedOnce {
        startedOnce = true
        recorder.start()
      }
    }
    .onDisappear { recorder.cancel() }
  }

  @ViewBuilder
  private var recordingBody: some View {
    switch recorder.phase {
    case .idle:
      // Back from "Type instead" (or a take that was cancelled): not recording.
      Button {
        recorder.start()
      } label: {
        Label("Tap to speak", systemImage: "mic.fill").frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .tint(brand)
      typeInstead
    case .recording:
      Image(systemName: "mic.fill")
        .font(.system(size: 40))
        .foregroundStyle(accent)
        .scaleEffect(1 + 0.35 * recorder.level)
        .animation(.easeOut(duration: 0.12), value: recorder.level)
        .frame(height: 64)
      Text(String(format: "0:%02d", Int(recorder.elapsed)))
        .font(.system(.body, design: .monospaced))
        .foregroundStyle(.secondary)
      Button(role: .destructive) {
        recorder.stop()
      } label: {
        Label("Stop", systemImage: "stop.fill").frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .tint(brand)
      typeInstead
    case .denied:
      Image(systemName: "mic.slash.fill").font(.title2).foregroundStyle(.orange)
      Text("Allow the microphone for Waves in the Watch app's settings, or type instead.")
        .font(.caption2)
        .multilineTextAlignment(.center)
      typeInstead
    case .failed(let text):
      Image(systemName: "waveform.slash").font(.title2).foregroundStyle(.orange)
      Text(text).font(.footnote)
      Button {
        recorder.start()
      } label: {
        Label("Try again", systemImage: "mic.fill").frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .tint(brand)
      typeInstead
    }
  }

  private var typeInstead: some View {
    NavigationLink(destination: TypeInsteadView(onSent: { dismiss() })) {
      Text("Type instead").font(.caption2)
    }
    .buttonStyle(.plain)
    .foregroundStyle(.secondary)
    .simultaneousGesture(TapGesture().onEnded { recorder.cancel() })
  }

  private func status(icon: String, text: String, detail: String?, spinner: Bool) -> some View {
    // Scrolls, and the text wraps: a long line was cut off ("Will add when your p…") under Done.
    ScrollView {
    VStack(spacing: 6) {
      if spinner {
        ProgressView()
      } else {
        Image(systemName: icon).font(.title2).foregroundStyle(accent)
      }
      Text(text).font(.footnote).multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
      if let detail {
        Text(detail).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
          .fixedSize(horizontal: false, vertical: true)
      }
      if !spinner {
        Button("Done") {
          relay.resetVoiceOutcome()
          dismiss()
        }
        .buttonStyle(.bordered)
      }
    }
    }
  }
}

// The keyboard path, kept for when speaking is not an option (noisy room,
// microphone refused). TextFieldLink opens the system input sheet.
struct TypeInsteadView: View {
  @EnvironmentObject var relay: WatchRelay
  /// Closes the Speak screen this was opened from, so a send lands back on Home.
  var onSent: () -> Void
  @State private var text: String = ""

  private var transcript: String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        // A plain TextField reaches dictation in two taps — open the field, then
        // pick the mic out of the input menu — which is a strange way to enter a
        // screen called "Speak". TextFieldLink presents that same system input
        // controller straight from this button, so the screen opens speaking.
        // Whatever comes back (dictated, scribbled, or typed on a Mac keyboard in
        // the Simulator, which has no dictation) lands in `text` to be read back
        // before it is sent, since a misheard amount is worth catching here
        // rather than on the phone.
        TextFieldLink(prompt: Text("Say what you spent")) {
          Label(transcript.isEmpty ? "Speak" : "Say again", systemImage: "mic.fill")
            .frame(maxWidth: .infinity)
        } onSubmit: { spoken in
          text = spoken
        }
        .buttonStyle(.borderedProminent)
        .tint(brand)

        if transcript.isEmpty {
          Text("e.g. add 500 to Goa")
            .font(.caption2)
            .foregroundStyle(.secondary)
        } else {
          Text(transcript)
            .font(.footnote)
            .frame(maxWidth: .infinity, alignment: .leading)
        }

        Button {
          relay.voiceAdd(transcript)
          onSent()
        } label: {
          Label("Send", systemImage: "paperplane.fill").frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .disabled(transcript.isEmpty)
      }
      .padding(.horizontal, 4)
    }
    .navigationTitle("Type")
  }
}
