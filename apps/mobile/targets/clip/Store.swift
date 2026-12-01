// What the clip remembers. The session lives in the clip's own keychain, the
// last group in its UserDefaults, and one non-secret hint in the App Group so
// the full app can offer "Continue with Apple" into the same group.

import Foundation
import Security

enum Store {
    private static let service = "app.wavs.mobile.clip"
    private static let account = "session"
    private static let lastGroupKey = "lastGroupId"
    private static let handoffKey = "clipHandoff"

    static var session: Session? {
        get {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                kSecAttrAccount as String: account, kSecReturnData as String: true,
            ]
            var out: CFTypeRef?
            guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data
            else { return nil }
            return try? JSONDecoder().decode(Session.self, from: data)
        }
        set {
            let match: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                kSecAttrAccount as String: account,
            ]
            SecItemDelete(match as CFDictionary)
            guard let newValue, let data = try? JSONEncoder().encode(newValue) else { return }
            var add = match
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    static var lastGroupId: String? {
        get { UserDefaults.standard.string(forKey: lastGroupKey) }
        set { UserDefaults.standard.set(newValue, forKey: lastGroupKey) }
    }

    /// `{"groupId": "...", "at": <ms>}` as JSON text; the full app reads and clears it (src/lib/clipHandoff.ts).
    static func writeHandoff(groupId: String) {
        let hint = ["groupId": groupId, "at": Int(Date().timeIntervalSince1970 * 1000)] as [String: Any]
        guard let data = try? JSONSerialization.data(withJSONObject: hint),
            let text = String(data: data, encoding: .utf8)
        else { return }
        UserDefaults(suiteName: Config.appGroup)?.set(text, forKey: handoffKey)
    }
}
