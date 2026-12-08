// The one screen's state. Every step is a case of `Stage`; nothing navigates.

import AuthenticationServices
import CryptoKit
import SwiftUI

@MainActor
final class ClipModel: ObservableObject {
    enum Stage: Equatable {
        case loading
        case noToken
        case dead(String)  // a LocalizedStringKey, English text
        case company(String)  // group name; members stay private, so only "Get Waves"
        case preview
        case needName
        case claim
        case pending
        case balance
        case failed(String)
    }

    @Published var stage: Stage = .loading
    @Published var busy = false
    @Published var group: GroupInfo?
    @Published var memberCount = 0
    @Published var claimable: [Claimable] = []
    @Published var summary: Summary?
    @Published var name = ""
    /// Payments marked as paid in this run, by `Payment.id`.
    @Published var marked: Set<String> = []
    /// Payments whose link did not open: show the handle to copy instead.
    @Published var linkFailed: Set<String> = []
    @Published var notice: String?
    @Published var showGetWaves = false

    private let backend = Backend()
    private var token: String?
    private var nonce = ""
    private var mutationIds: [String: String] = [:]
    private var appleName: String?

    // MARK: Launch

    func start(url: URL?) async {
        if let url, let found = InviteLink.token(from: url.absoluteString) {
            token = found
            await loadPreview()
        } else {
            await resume()
        }
    }

    /// Relaunched with no link: show the saved group's balance, if there is one.
    private func resume() async {
        guard Store.lastGroupId != nil, Store.session != nil else { return stage = .noToken }
        await loadSummary()
    }

    func paste(_ text: String) async {
        guard let found = InviteLink.token(from: text) else { return notice = "That is not a Waves invite link." }
        notice = nil
        token = found
        stage = .loading
        await loadPreview()
    }

    private func loadPreview() async {
        guard let token else { return stage = .noToken }
        do {
            let found = try await backend.preview(token: token)
            group = found.group
            memberCount = found.memberCount
            claimable = found.claimable
            if found.group.type == "company" { return stage = .company(found.group.name) }
            // Already signed in from an earlier run: go straight on.
            if Store.session != nil { await afterSignIn() } else { stage = .preview }
        } catch let error as ClipError {
            fail(error)
        } catch {
            stage = .failed("Something went wrong. Try again.")
        }
    }

    // MARK: Sign in

    func prepare(_ request: ASAuthorizationAppleIDRequest) {
        nonce = UUID().uuidString
        request.requestedScopes = [.fullName]
        request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    func signedIn(_ result: Result<ASAuthorization, Error>) async {
        guard case .success(let auth) = result,
            let credential = auth.credential as? ASAuthorizationAppleIDCredential,
            let data = credential.identityToken, let identity = String(data: data, encoding: .utf8)
        else { return }  // cancelled, or Apple gave nothing: stay on the button
        let formatter = PersonNameComponentsFormatter()
        appleName = credential.fullName.map { formatter.string(from: $0) }.flatMap { $0.isEmpty ? nil : $0 }
        busy = true
        defer { busy = false }
        do {
            let session = try await backend.signIn(identityToken: identity, nonce: nonce)
            Store.session = session
            if let appleName {
                await backend.saveName(appleName, session: session)
            } else {
                await backend.markSource(session: session)
            }
            await afterSignIn()
        } catch let error as ClipError {
            fail(error)
        } catch {
            stage = .failed("Something went wrong. Try again.")
        }
    }

    private func afterSignIn() async {
        guard let session = Store.session else { return stage = .preview }
        if appleName == nil, !(await backend.hasName(session: session)) { return stage = .needName }
        nextStep()
    }

    func saveTypedName() async {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let session = Store.session else { return }
        busy = true
        await backend.saveName(trimmed, session: session)
        busy = false
        appleName = trimmed
        nextStep()
    }

    private func nextStep() {
        // A friend usually added this person as a placeholder first: their debts sit on it.
        if claimable.isEmpty { Task { await join(claim: nil) } } else { stage = .claim }
    }

    // MARK: Join

    func join(claim: String?) async {
        guard let token, let session = await freshSession() else { return stage = .preview }
        busy = true
        defer { busy = false }
        do {
            let result = try await backend.join(
                token: token, claim: claim, name: claim == nil ? nil : appleName, session: session)
            group = result.group
            Store.lastGroupId = result.group.id
            Store.writeHandoff(groupId: result.group.id)
            showGetWaves = true
            if result.pending == true { return stage = .pending }
            await loadSummary()
        } catch let error as ClipError {
            fail(error)
        } catch {
            stage = .failed("Something went wrong. Try again.")
        }
    }

    // MARK: Balance and settle

    func loadSummary() async {
        guard let groupId = Store.lastGroupId ?? group?.id, let session = await freshSession() else {
            return stage = .noToken
        }
        do {
            summary = try await backend.summary(groupId: groupId, session: session)
            group = group ?? GroupInfo(
                id: groupId, name: summary?.group.name ?? "", coverEmoji: summary?.group.coverEmoji, type: nil)
            showGetWaves = true
            stage = .balance
        } catch let error as ClipError {
            // Not a member any more (or the claim is still waiting): nothing to show.
            if error.status == 404 { Store.lastGroupId = nil; return stage = group == nil ? .noToken : .pending }
            fail(error)
        } catch {
            stage = .failed("Something went wrong. Try again.")
        }
    }

    func markPaid(_ payment: Payment) async {
        guard let summary, let session = await freshSession() else { return }
        let key = mutationIds[payment.id] ?? UUID().uuidString
        mutationIds[payment.id] = key
        busy = true
        defer { busy = false }
        do {
            try await backend.recordSettlement(
                group: summary.group.id, payment: payment, from: summary.me.memberId, mutationId: key,
                session: session)
            marked.insert(payment.id)
            notice = nil
        } catch {
            notice = "Could not save that. Try again."
        }
    }

    func pay(_ payment: Payment) {
        guard let uri = payment.link?.uri, let url = URL(string: uri) else {
            linkFailed.insert(payment.id)
            return
        }
        UIApplication.shared.open(url) { opened in
            if !opened { Task { @MainActor in self.linkFailed.insert(payment.id) } }
        }
    }

    // MARK: Plumbing

    /// A session good for at least another minute, refreshed if needed. Nil means sign in again.
    private func freshSession() async -> Session? {
        guard let current = Store.session else { return nil }
        if current.expiresAt.timeIntervalSinceNow > 60 { return current }
        guard let renewed = try? await backend.refresh(current) else {
            Store.session = nil
            return nil
        }
        Store.session = renewed
        return renewed
    }

    private func fail(_ error: ClipError) {
        switch error.code {
        case "ACCOUNT_REQUIRED", "NOT_AUTHENTICATED":
            Store.session = nil
            notice = "Sign in to continue."
            stage = group == nil ? .noToken : .preview
        case "REMOVED_FROM_GROUP": stage = .dead("You were removed from this group. Ask an admin for a new invite.")
        case "LEFT_GROUP": stage = .dead("You left this group. Ask a member to send you a new invite link.")
        case "INVITE_INVALID", "NO_TOKEN": stage = .dead("This invite link is no longer valid.")
        case "NOT_CLAIMABLE":
            stage = .dead("That place has already been taken. Ask the group for a new invite link.")
        default: stage = .failed("Something went wrong. Try again.")
        }
    }

    func retry() async {
        stage = .loading
        if token != nil { await loadPreview() } else { await resume() }
    }
}
