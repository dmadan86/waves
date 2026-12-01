// The clip's four HTTP calls, plus the small ones around sign-in. URLSession
// only. All money logic stays on the server: this file moves strings.

import Foundation

enum Config {
    // Same values as eas.json (guarded by test/clipTarget.test.ts). The key is publishable.
    static let supabaseURL = "https://ywojpnfyxxltvihqmcni.supabase.co"
    static let publishableKey = "sb_publishable_QmIIZxgp1tNw-OMxATbsfQ_aENGDmNz"
    static let webURL = "https://app.wavs.co.in"
    static let appGroup = "group.app.wavs.mobile"
}

/// A refusal from the server. `code` is the stable app-level code (ACCOUNT_REQUIRED, INVITE_INVALID, ...).
struct ClipError: Error {
    let code: String
    let status: Int
    static let network = ClipError(code: "NETWORK", status: 0)
}

struct GroupInfo: Decodable, Equatable {
    let id: String
    let name: String
    let coverEmoji: String?
    let type: String?
}

struct Claimable: Decodable, Equatable, Identifiable {
    let memberId: String
    let name: String?
    var id: String { memberId }
}

struct InvitePreview: Decodable {
    let group: GroupInfo
    let memberCount: Int
    let claimable: [Claimable]
}

struct JoinResult: Decodable {
    let group: GroupInfo
    let memberId: String?
    let pending: Bool?
}

struct PayLink: Decodable, Equatable {
    let kind: String
    let uri: String
}

struct Payment: Decodable, Equatable, Identifiable {
    let toMemberId: String
    let toName: String
    let amount: String
    let currency: String
    let display: String
    let rail: String
    let method: String
    let handle: String?
    let link: PayLink?
    var id: String { "\(toMemberId)|\(currency)|\(amount)" }
}

struct Incoming: Decodable, Equatable {
    let fromName: String
    let display: String
}

struct Summary: Decodable, Equatable {
    struct Group: Decodable, Equatable {
        let id: String
        let name: String
        let coverEmoji: String?
    }
    struct Me: Decodable, Equatable { let memberId: String }
    let group: Group
    let me: Me
    let pay: [Payment]
    let receive: [Incoming]
    let pendingMine: Int
}

struct Session: Codable, Equatable {
    var accessToken: String
    var refreshToken: String
    var expiresAt: Date
    var userId: String
    var isNewAccount: Bool
}

struct Backend {
    private let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()

    private func send<T: Decodable>(
        _ url: String, method: String = "POST", token: String? = nil,
        body: [String: Any]? = nil, extra: [String: String] = [:], as type: T.Type
    ) async throws -> T {
        let data = try await raw(url, method: method, token: token, body: body, extra: extra)
        if T.self == Empty.self { return Empty() as! T }
        return try decoder.decode(T.self, from: data)
    }

    private struct Empty: Decodable {}

    private func raw(
        _ url: String, method: String, token: String?, body: [String: Any]?, extra: [String: String]
    ) async throws -> Data {
        guard let target = URL(string: url) else { throw ClipError.network }
        var request = URLRequest(url: target, timeoutInterval: 20)
        request.httpMethod = method
        request.setValue(Config.publishableKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(token ?? Config.publishableKey)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (key, value) in extra { request.setValue(value, forHTTPHeaderField: key) }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let data: Data
        let response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: request) } catch { throw ClipError.network }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200..<300).contains(status) { return data }
        // Edge functions answer {code, message}; PostgREST {code, message}; auth {error_code, msg}; the route {error}.
        let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let code = (object?["code"] as? String) ?? (object?["error_code"] as? String)
            ?? (object?["error"] as? String) ?? "HTTP_\(status)"
        throw ClipError(code: code, status: status)
    }

    // MARK: Invite

    func preview(token: String) async throws -> InvitePreview {
        try await send(
            "\(Config.supabaseURL)/functions/v1/invite-accept",
            body: ["token": token, "mode": "preview"], as: InvitePreview.self)
    }

    func join(token: String, claim: String?, name: String?, session: Session) async throws -> JoinResult {
        var body: [String: Any] = ["token": token, "mode": "join"]
        if let claim { body["claimMemberId"] = claim }
        if let name { body["displayName"] = name }
        return try await send(
            "\(Config.supabaseURL)/functions/v1/invite-accept",
            token: session.accessToken, body: body, as: JoinResult.self)
    }

    // MARK: Auth

    private struct TokenResponse: Decodable {
        struct User: Decodable { let id: String; let createdAt: Date? }
        let accessToken: String
        let refreshToken: String
        let expiresIn: Double
        let user: User
    }

    private var isoDecoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .custom { decoder in
            let text = try decoder.singleValueContainer().decode(String.self)
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = formatter.date(from: text) { return date }
            formatter.formatOptions = [.withInternetDateTime]
            if let date = formatter.date(from: text) { return date }
            throw DecodingError.dataCorruptedError(
                in: try decoder.singleValueContainer(), debugDescription: "bad date")
        }
        return decoder
    }

    private func session(from data: Data) throws -> Session {
        let response = try isoDecoder.decode(TokenResponse.self, from: data)
        let created = response.user.createdAt ?? .distantPast
        return Session(
            accessToken: response.accessToken, refreshToken: response.refreshToken,
            expiresAt: Date().addingTimeInterval(response.expiresIn), userId: response.user.id,
            isNewAccount: Date().timeIntervalSince(created) < 300)
    }

    /// Hashed nonce went to Apple; the raw one goes here (same rule as `appleNativeSignIn`).
    func signIn(identityToken: String, nonce: String) async throws -> Session {
        try session(
            from: try await raw(
                "\(Config.supabaseURL)/auth/v1/token?grant_type=id_token", method: "POST", token: nil,
                body: ["provider": "apple", "id_token": identityToken, "nonce": nonce], extra: [:]))
    }

    func refresh(_ old: Session) async throws -> Session {
        var fresh = try session(
            from: try await raw(
                "\(Config.supabaseURL)/auth/v1/token?grant_type=refresh_token", method: "POST", token: nil,
                body: ["refresh_token": old.refreshToken], extra: [:]))
        fresh.isNewAccount = old.isNewAccount
        return fresh
    }

    /// Mirrors `persistDisplayName`: auth metadata, then the profile row.
    func saveName(_ name: String, session: Session) async {
        var data: [String: Any] = ["display_name": name]
        if session.isNewAccount { data["signup_source"] = "app_clip" }
        _ = try? await raw(
            "\(Config.supabaseURL)/auth/v1/user", method: "PUT", token: session.accessToken,
            body: ["data": data], extra: [:])
        for attempt in 1...5 {
            let rows = try? await raw(
                "\(Config.supabaseURL)/rest/v1/profiles?id=eq.\(session.userId)&select=id", method: "PATCH",
                token: session.accessToken, body: ["display_name": name],
                extra: ["Prefer": "return=representation"])
            if let rows, let list = try? JSONSerialization.jsonObject(with: rows) as? [Any], !list.isEmpty { return }
            try? await Task.sleep(nanoseconds: UInt64(250_000_000 * attempt))
        }
    }

    /// Sign-up source for an Apple sign-in that came with no name (a returning account).
    func markSource(session: Session) async {
        guard session.isNewAccount else { return }
        _ = try? await raw(
            "\(Config.supabaseURL)/auth/v1/user", method: "PUT", token: session.accessToken,
            body: ["data": ["signup_source": "app_clip"]], extra: [:])
    }

    func hasName(session: Session) async -> Bool {
        guard
            let data = try? await raw(
                "\(Config.supabaseURL)/rest/v1/profiles?id=eq.\(session.userId)&select=display_name",
                method: "GET", token: session.accessToken, body: nil, extra: [:]),
            let rows = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]],
            let name = (rows.first?["display_name"] as? String)?.trimmingCharacters(in: .whitespaces)
        else { return false }
        // The sign-up trigger falls back to "Guest" when it has no name.
        return !name.isEmpty && name != "Guest"
    }

    // MARK: Group

    func summary(groupId: String, session: Session) async throws -> Summary {
        try await send(
            "\(Config.webURL)/api/clip/summary", token: session.accessToken,
            body: ["groupId": groupId, "locale": Locale.current.identifier], as: Summary.self)
    }

    /// One `clientMutationId` per payment, kept across retries, so a retry cannot double-record.
    func recordSettlement(group: String, payment: Payment, from: String, mutationId: String, session: Session)
        async throws
    {
        let _: Empty = try await send(
            "\(Config.supabaseURL)/rest/v1/rpc/waves_record_settlement", token: session.accessToken,
            body: [
                "p_group_id": group, "p_from_member_id": from, "p_to_member_id": payment.toMemberId,
                "p_amount": payment.amount, "p_method": payment.method, "p_rail": payment.rail,
                "p_currency": payment.currency, "p_note": NSNull(), "p_allocations": [Any](),
                "p_client_mutation_id": mutationId,
            ], as: Empty.self)
    }
}
