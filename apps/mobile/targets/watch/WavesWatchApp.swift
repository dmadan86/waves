import SwiftUI
import CoreLocation
import WatchConnectivity

// Waves — Apple Watch companion.
//
// Sends intents to the paired phone over WatchConnectivity and shows what the
// phone relays back. The wire shapes match @waves/core's relay contract:
//   watch → phone: {t:"quickAdd"|"voiceAdd"|"requestRecent", ...}
//                  and a recorded clip as a file (transferFile) with metadata
//                  {t:"voiceClip", id, durationMs}
//   phone → watch: {t:"recent", items:[...]} | {t:"settings", recentCount, currency} | {t:"ack", ok}
//                  | {t:"voiceResult", id, status:"added"|"review"|"error", text, error?}
//
// UNVERIFIED: authored on Windows without Xcode. Build on a Mac/EAS before trust.

// MARK: - Relay

struct RecentItem: Identifiable {
  let id = UUID()
  let title: String
  let subtitle: String
  let amountText: String
  let whenText: String
  /// Set when Quick add can add this expense again in one tap.
  var repeatNote = ""
  var repeatAmount: String? = nil
  var repeatCurrency: String? = nil
  var repeatCategory: String? = nil
}

/// Where a recorded clip is on its way to becoming an expense.
enum VoiceOutcome: Equatable {
  case idle
  case sending
  /// Handed to WatchConnectivity but no answer yet — the phone is out of reach.
  case queued
  case added(String)
  case review
  case failed(String)
}

final class WatchRelay: NSObject, ObservableObject, WCSessionDelegate, CLLocationManagerDelegate {
  @Published var recent: [RecentItem] = []
  @Published var recentCount: Int = 5
  /// The phone's default currency from the last `settings` message, kept across
  /// launches. nil until the phone has told us: the watch never guesses one, and
  /// an add sent without a currency is booked in the phone's own default.
  @Published var currency: String? = UserDefaults.standard.string(forKey: "phoneCurrency")
  /// Pro: Speak records audio for the server to understand. Free: Speak uses the watch's own
  /// dictation and sends text, which the phone can add without Waves being open (audio on Free
  /// needs the iPhone app in front to transcribe). Unknown until the phone says: assume Free.
  @Published var audioVoice: Bool = UserDefaults.standard.bool(forKey: "audioVoice")
  @Published var lastAckOk: Bool? = nil
  @Published var reachable: Bool = false
  /// An expense this watch sent that WatchConnectivity could not deliver.
  @Published var lastSendFailed: Bool = false
  /// Expenses and clips handed to WatchConnectivity that have not reached the phone yet.
  @Published var waiting: Int = 0
  /// The latest voice clip's journey, shown on the Speak screen.
  @Published var voiceOutcome: VoiceOutcome = .idle
  private var currentClipId: String?
  private var queuedTimer: Timer?

  private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }
  private let locator = CLLocationManager()

  override init() {
    super.init()
    locator.delegate = self
    locator.desiredAccuracy = kCLLocationAccuracyHundredMeters
    guard let session else { return }
    session.delegate = self
    session.activate()
  }

  /// When and where this capture happened, from the wrist. It can reach the phone
  /// hours later, so the phone's clock and GPS at arrival would be wrong. A fix
  /// older than 10 minutes is left out; the phone then uses its own.
  private func whenWhere() -> [String: Any] {
    let day = DateFormatter()
    day.calendar = Calendar(identifier: .gregorian)
    day.locale = Locale(identifier: "en_US_POSIX")
    day.timeZone = .current
    day.dateFormat = "yyyy-MM-dd"
    var out: [String: Any] = ["on": day.string(from: Date())]
    switch locator.authorizationStatus {
    case .notDetermined:
      locator.requestWhenInUseAuthorization()
    case .authorizedWhenInUse, .authorizedAlways:
      if let fix = locator.location, fix.timestamp.timeIntervalSinceNow > -600 {
        out["lat"] = fix.coordinate.latitude
        out["lng"] = fix.coordinate.longitude
      }
      locator.requestLocation() // fresh for the next one
    default:
      break
    }
    return out
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {
      manager.requestLocation()
    }
  }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {}
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

  // Matches @waves/core's WATCH_RELAY_VERSION so a version-skewed phone rejects us.
  private let relayVersion = 1

  func requestRecent() {
    send(["t": "requestRecent", "count": recentCount])
  }

  /// `amount` is what was dialled, in whole units. No minor-unit scaling here: the
  /// watch knows nothing of a currency's decimals (JPY has none, KWD three), so the
  /// phone scales it for the currency it books in.
  func quickAdd(amount: Int, currency: String?, note: String, category: String? = nil) {
    lastAckOk = nil
    var payload: [String: Any] = [
      "t": "quickAdd",
      // A stable id per intent so a transport retry of the same tap is
      // idempotent on the phone rather than creating a duplicate expense.
      "id": UUID().uuidString,
      "amount": String(amount),
      "note": note,
    ].merging(whenWhere()) { current, _ in current }
    if let category { payload["category"] = category }
    // Echoed so the phone can tell a watch holding its current settings from a stale one.
    if let currency {
      payload["currency"] = currency
      payload["confirmedCurrency"] = currency
    }
    // Clear the warning only if the payload was actually accepted for delivery.
    // Clearing up front and then hitting the guard in `send` — session not yet
    // activated right after launch — dropped the expense and left no warning,
    // the silent loss this whole change exists to stop.
    lastSendFailed = !send(payload)
  }

  func voiceAdd(_ transcript: String) {
    lastAckOk = nil
    let payload: [String: Any] = ["t": "voiceAdd", "id": UUID().uuidString, "transcript": transcript]
    lastSendFailed = !send(payload.merging(whenWhere()) { current, _ in current })
  }

  /// Send a recorded clip to the phone with `transferFile`, which is queued and
  /// survives the phone being out of reach. The outcome comes back as a
  /// `voiceResult` message — immediately when the phone is reachable, otherwise
  /// whenever it next runs Waves.
  func sendClip(_ url: URL, durationMs: Int) {
    guard let session, session.activationState == .activated else {
      voiceOutcome = .failed("Phone not connected")
      try? FileManager.default.removeItem(at: url)
      return
    }
    let id = UUID().uuidString
    currentClipId = id
    voiceOutcome = .sending
    session.transferFile(
      url,
      metadata: ["t": "voiceClip", "id": id, "durationMs": durationMs, "version": relayVersion]
        .merging(whenWhere()) { current, _ in current }
    )
    refreshWaiting()
    // transferFile alone waits until Waves next runs on the phone. A live message
    // wakes the iOS app in the background, which then takes the queued file now.
    if session.isReachable {
      session.sendMessage(["t": "voiceClip", "id": id, "version": relayVersion], replyHandler: nil)
    }
    // Not reachable: say so rather than spin on "Sending…" for minutes. The
    // transfer stays queued and the answer still lands when it arrives.
    queuedTimer?.invalidate()
    // A reachable phone is working on it (speech to text, then the expense): give it longer
    // before saying "queued", which read as broken with the phone right there.
    let wait: TimeInterval = session.isReachable ? 40 : 12
    queuedTimer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in
      guard let self, self.currentClipId == id, self.voiceOutcome == .sending else { return }
      self.voiceOutcome = .queued
    }
  }

  func resetVoiceOutcome() {
    if voiceOutcome != .sending && voiceOutcome != .queued { voiceOutcome = .idle }
  }

  private static func voiceErrorText(_ code: String?, _ text: String) -> String {
    switch code {
    case "clarify": return text.isEmpty ? "Try again with an amount" : text
    case "no-amount": return "No amount heard"
    case "nothing-heard": return "Didn't catch that"
    case "payer": return "Open Waves to add what someone else paid"
    default: return "Couldn't add that. Try again."
    }
  }

  /// Hand a message to WatchConnectivity for delivery. Returns whether it was
  /// accepted: `false` means there was no activated session to take it, so the
  /// caller (an expense send) must surface that rather than assume it left.
  /// `requestRecent` ignores the result — a missed recent-list refresh is not a
  /// lost expense and must not raise the expense-drop warning.
  /// Counted from WatchConnectivity's own queue, so it is right after a relaunch too.
  private func refreshWaiting() {
    guard let session else { return }
    let expenses = session.outstandingUserInfoTransfers.filter {
      let kind = $0.userInfo["t"] as? String
      return kind == "quickAdd" || kind == "voiceAdd"
    }.count
    let count = expenses + session.outstandingFileTransfers.count
    DispatchQueue.main.async { self.waiting = count }
  }

  @discardableResult
  private func send(_ message: [String: Any]) -> Bool {
    guard let session, session.activationState == .activated else { return false }
    var payload = message
    payload["version"] = relayVersion
    let kind = message["t"] as? String
    if kind == "quickAdd" || kind == "voiceAdd" {
      // An expense always goes through Apple's queue, which survives the phone
      // app being closed, the phone being off and either device restarting. A
      // live sendMessage can report success and still be lost (seen on a phone
      // that was switched off). The live message is only a nudge that wakes the
      // phone app to take the queue now; requestRecent is harmless to repeat.
      session.transferUserInfo(payload)
      refreshWaiting()
      if session.isReachable {
        session.sendMessage(
          ["t": "requestRecent", "count": recentCount, "version": relayVersion],
          replyHandler: nil, errorHandler: nil)
      }
      return true
    }
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil) { [weak self] _ in
        session.transferUserInfo(payload)
        self?.refreshWaiting()
      }
    } else {
      session.transferUserInfo(payload)
      refreshWaiting()
    }
    return true
  }

  // MARK: WCSessionDelegate

  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    DispatchQueue.main.async {
      self.reachable = session.isReachable
      if activationState == .activated { self.requestRecent() }
    }
    refreshWaiting()
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    handle(message)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    handle(applicationContext)
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    handle(userInfo)
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    DispatchQueue.main.async { self.reachable = session.isReachable }
    refreshWaiting()
  }

  /**
   * The outcome of a `transferUserInfo` — the path every intent takes whenever
   * the phone is not reachable, which on a wrist is most of the time.
   *
   * Without this method WatchConnectivity has nowhere to report a failed
   * transfer, so an expense spoken or dialled here could disappear between the
   * watch and the phone with nothing shown: the view dismisses on tap and the
   * only other signal, `ack`, comes from a phone that never got the message.
   *
   * Only the intents that carry an expense raise the warning. A lost
   * `requestRecent` costs nothing — the list simply stays as it was, which the
   * Recent screen already shows honestly.
   */
  func session(
    _ session: WCSession,
    didFinish userInfoTransfer: WCSessionUserInfoTransfer,
    error: Error?
  ) {
    refreshWaiting()
    let kind = userInfoTransfer.userInfo["t"] as? String
    guard kind == "quickAdd" || kind == "voiceAdd" else { return }
    let failed = error != nil
    DispatchQueue.main.async { self.lastSendFailed = failed }
  }

  /// A clip's file transfer finished. Success only means it reached the phone;
  /// the outcome is the `voiceResult`. A failure is terminal.
  func session(
    _ session: WCSession,
    didFinish fileTransfer: WCSessionFileTransfer,
    error: Error?
  ) {
    try? FileManager.default.removeItem(at: fileTransfer.file.fileURL)
    refreshWaiting()
    guard error != nil else { return }
    DispatchQueue.main.async {
      self.queuedTimer?.invalidate()
      self.lastSendFailed = true
      if self.voiceOutcome == .sending || self.voiceOutcome == .queued {
        self.voiceOutcome = .failed("Couldn't reach your phone")
      }
    }
  }

  private func handle(_ message: [String: Any]) {
    guard let t = message["t"] as? String else { return }
    DispatchQueue.main.async {
      switch t {
      case "recent":
        let raw = message["items"] as? [[String: Any]] ?? []
        self.recent = raw.map {
          RecentItem(
            title: $0["title"] as? String ?? "",
            subtitle: $0["subtitle"] as? String ?? "",
            amountText: $0["amountText"] as? String ?? "",
            whenText: $0["whenText"] as? String ?? "",
            repeatNote: $0["repeatNote"] as? String ?? "",
            repeatAmount: $0["repeatAmount"] as? String,
            repeatCurrency: $0["repeatCurrency"] as? String,
            repeatCategory: $0["repeatCategory"] as? String
          )
        }
      case "settings":
        if let n = message["recentCount"] as? Int { self.recentCount = n }
        if let a = message["audioVoice"] as? Bool {
          self.audioVoice = a
          UserDefaults.standard.set(a, forKey: "audioVoice")
        }
        if let c = message["currency"] as? String, !c.isEmpty {
          self.currency = c
          UserDefaults.standard.set(c, forKey: "phoneCurrency")
        }
      case "voiceResult":
        // Ignore an answer for a clip that is not the current one.
        guard (message["id"] as? String) == self.currentClipId else { break }
        self.queuedTimer?.invalidate()
        let text = message["text"] as? String ?? ""
        switch message["status"] as? String {
        case "added": self.voiceOutcome = .added(text)
        case "review": self.voiceOutcome = .review
        default:
          self.voiceOutcome = .failed(Self.voiceErrorText(message["error"] as? String, text))
        }
      case "ack":
        self.lastAckOk = message["ok"] as? Bool ?? false
      default:
        break
      }
    }
  }
}

// MARK: - App

@main
struct WavesWatchApp: App {
  @StateObject private var relay = WatchRelay()

  var body: some Scene {
    WindowGroup {
      HomeView().environmentObject(relay)
    }
  }
}
