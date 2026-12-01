// The one screen. Header on top, the current step in the middle, small links at the bottom.

import AuthenticationServices
import StoreKit
import SwiftUI

private func L(_ key: String, _ args: CVarArg...) -> String {
    String(format: NSLocalizedString(key, comment: ""), arguments: args)
}

struct ClipView: View {
    @ObservedObject var model: ClipModel

    var body: some View {
        ScrollView {
            VStack(spacing: Theme.gap) {
                header
                content
                if let notice = model.notice {
                    Text(LocalizedStringKey(notice)).font(.footnote).foregroundStyle(Theme.owe)
                }
                footer
            }
            .padding(16)
        }
        .background(Theme.background.ignoresSafeArea())
        .foregroundStyle(Theme.text)
        .tint(Theme.brand)
        .appStoreOverlay(isPresented: $model.showGetWaves) {
            SKOverlay.AppClipConfiguration(position: .bottom)
        }
    }

    // MARK: Header

    @ViewBuilder private var header: some View {
        if let group = model.group {
            VStack(spacing: 4) {
                Text(group.coverEmoji ?? "💫").font(.system(size: 40))
                Text(group.name).font(.title3.weight(.semibold)).multilineTextAlignment(.center)
                if model.stage == .preview || model.stage == .claim {
                    Text(L("%lld in this group", model.memberCount)).font(.footnote)
                        .foregroundStyle(Theme.textMuted)
                }
            }
            .frame(maxWidth: .infinity)
        }
    }

    // MARK: Steps

    @ViewBuilder private var content: some View {
        switch model.stage {
        case .loading:
            ProgressView().padding(.top, 40)
        case .noToken:
            noToken
        case .dead(let key):
            card { Text(LocalizedStringKey(key)).foregroundStyle(Theme.textMuted) }
        case .company:
            card {
                Text("Download Waves to join this group.").foregroundStyle(Theme.textMuted)
                Button("Get Waves") { model.showGetWaves = true }.buttonStyle(Primary())
            }
        case .preview:
            card {
                Text("Sign in to join and see what you owe.").font(.subheadline)
                    .foregroundStyle(Theme.textMuted)
                SignInWithAppleButton(
                    .continue,
                    onRequest: { model.prepare($0) },
                    onCompletion: { result in Task { await model.signedIn(result) } }
                )
                .signInWithAppleButtonStyle(.black)
                .frame(height: 44)
            }
            .disabled(model.busy)
        case .needName:
            card {
                Text("What should we call you?").font(.subheadline.weight(.medium))
                TextField("Your name", text: $model.name)
                    .textContentType(.name).padding(10)
                    .background(Theme.background, in: RoundedRectangle(cornerRadius: Theme.radius))
                Button("Continue") { Task { await model.saveTypedName() } }
                    .buttonStyle(Primary()).disabled(model.name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        case .claim:
            card {
                Text("Is one of these you?").font(.subheadline.weight(.medium))
                ForEach(model.claimable) { person in
                    Button(person.name ?? "—") { Task { await model.join(claim: person.memberId) } }
                        .buttonStyle(Row())
                }
                Button("I'm new") { Task { await model.join(claim: nil) } }.buttonStyle(Row(muted: true))
            }
            .disabled(model.busy)
        case .pending:
            card {
                Text("Asked the group admin. Your balance shows once they agree.")
                    .foregroundStyle(Theme.textMuted)
            }
        case .balance:
            balance
        case .failed(let key):
            card {
                Text(LocalizedStringKey(key)).foregroundStyle(Theme.textMuted)
                Button("Try again") { Task { await model.retry() } }.buttonStyle(Primary())
            }
        }
    }

    private var noToken: some View {
        card {
            Text("Open your invite link again").font(.subheadline.weight(.medium))
            Text("Or paste it here.").font(.footnote).foregroundStyle(Theme.textMuted)
            PasteButton(payloadType: String.self) { strings in
                guard let text = strings.first else { return }
                Task { @MainActor in await model.paste(text) }
            }
            .labelStyle(.titleAndIcon)
        }
    }

    @ViewBuilder private var balance: some View {
        if let summary = model.summary {
            let open = summary.pay.filter { !model.marked.contains($0.id) }
            if summary.pay.isEmpty && summary.receive.isEmpty {
                card { Text("You are all settled").font(.headline) }
            }
            ForEach(summary.pay) { payment in payRow(payment, group: summary.group.id) }
            if open.isEmpty && !summary.pay.isEmpty {
                Text("Marked as paid. They will confirm.").font(.footnote).foregroundStyle(Theme.textMuted)
            }
            if !summary.receive.isEmpty {
                card {
                    ForEach(Array(summary.receive.enumerated()), id: \.offset) { _, item in
                        Text(L("%1$@ owes you %2$@", item.fromName, item.display))
                            .foregroundStyle(Theme.owed)
                    }
                }
            }
            if summary.pendingMine > 0 {
                Text(L("%lld payments waiting to be confirmed", summary.pendingMine)).font(.footnote)
                    .foregroundStyle(Theme.textMuted)
            }
        }
    }

    private func payRow(_ payment: Payment, group: String) -> some View {
        card {
            Text(L("You owe %1$@ to %2$@", payment.display, payment.toName))
                .font(.headline).foregroundStyle(Theme.owe)
            if model.marked.contains(payment.id) {
                Label("Marked as paid", systemImage: "checkmark.circle").font(.subheadline)
                    .foregroundStyle(Theme.textMuted)
            } else {
                if payment.link != nil, !model.linkFailed.contains(payment.id) {
                    Button("Pay") { model.pay(payment) }.buttonStyle(Primary())
                } else if let handle = payment.handle {
                    HStack {
                        Text(handle).font(.subheadline.monospaced()).textSelection(.enabled)
                        Spacer()
                        Button("Copy") { UIPasteboard.general.string = handle }.font(.subheadline)
                    }
                }
                Button("Mark as paid") { Task { await model.markPaid(payment) } }
                    .buttonStyle(Row(muted: payment.link != nil || payment.handle != nil))
                    .disabled(model.busy)
            }
        }
    }

    // MARK: Pieces

    private func card<Content: View>(@ViewBuilder _ body: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: Theme.gap) { body() }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border))
    }

    private var footer: some View {
        let lang = ["en", "ta", "hi", "ar"].contains(Locale.current.language.languageCode?.identifier ?? "")
            ? (Locale.current.language.languageCode?.identifier ?? "en") : "en"
        return HStack(spacing: 16) {
            Link("Privacy", destination: URL(string: "https://wavs.co.in/\(lang)/privacy")!)
            Link("Terms", destination: URL(string: "https://wavs.co.in/\(lang)/terms")!)
            Link("Delete account", destination: URL(string: "https://wavs.co.in/\(lang)/delete-account")!)
        }
        .font(.caption).foregroundStyle(Theme.textMuted).padding(.top, 8)
    }
}

private struct Primary: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44)
            .foregroundStyle(Theme.onButtonPrimary)
            .background(Theme.buttonPrimary.opacity(configuration.isPressed ? 0.8 : 1),
                        in: RoundedRectangle(cornerRadius: Theme.radius))
    }
}

private struct Row: ButtonStyle {
    var muted = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body).frame(maxWidth: .infinity, minHeight: 44)
            .foregroundStyle(muted ? Theme.textMuted : Theme.brand)
            .background(Theme.background.opacity(configuration.isPressed ? 0.6 : 1),
                        in: RoundedRectangle(cornerRadius: Theme.radius))
    }
}
