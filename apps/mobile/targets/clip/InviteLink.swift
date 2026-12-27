// Reading a Waves invite link. A line-for-line port of `tokenFromScan`
// (apps/mobile/src/lib/inviteLink.ts): same shapes, same order, same refusals.
// Pure Foundation, so it can be self-checked on macOS (scripts/clip-selftest.swift).

import Foundation

enum InviteLink {
    /// The web app's domain, and the old one whose links must work for ever.
    static let hosts: Set<String> = ["app.openwaves.ai", "app.wavs.co.in"]
    private static let schemes: Set<String> = ["waves", "exp+waves"]

    /// The invite token in whatever was tapped, scanned or pasted, or nil.
    /// Fragment, then path, then query. Two shapes that disagree mean no token.
    static func token(from data: String) -> String? {
        let text = data.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }

        // The fragment is cut off the raw string first, so it can never be read as query.
        var fragment = ""
        var withoutFragment = text
        if let hash = text.firstIndex(of: "#") {
            fragment = String(text[text.index(after: hash)...])
            withoutFragment = String(text[..<hash])
        }

        guard let parts = URLComponents(string: withoutFragment),
              let remainder = joinRemainder(parts)
        else { return nil }
        // A token is one path segment; `/join/a/b` is some other page.
        if remainder.contains("/") { return nil }

        var queried: String?
        if let query = parts.percentEncodedQuery,
           let match = try? NSRegularExpression(pattern: "(?:^|&)token=([^&]+)")
               .firstMatch(in: query, range: NSRange(query.startIndex..., in: query)),
           let range = Range(match.range(at: 1), in: query)
        {
            queried = String(query[range])
        }

        let candidates = [clean(fragment), clean(remainder), clean(queried)].compactMap { $0 }
        guard let first = candidates.first else { return nil }
        if candidates.contains(where: { $0 != first }) { return nil }
        return first
    }

    /// What follows `/join` in the path: "" for the root, the segment for the path form, nil if not a join URL.
    private static func afterJoin(_ path: String) -> String? {
        if path == "/join" { return "" }
        if path.hasPrefix("/join/") { return String(path.dropFirst("/join/".count)) }
        return nil
    }

    private static func joinRemainder(_ parts: URLComponents) -> String? {
        let scheme = (parts.scheme ?? "").lowercased()
        let host = (parts.host ?? "").lowercased()
        var path = parts.percentEncodedPath
        while path.hasSuffix("/") { path.removeLast() }
        if path.isEmpty { path = "/" }

        if scheme == "https" {
            return hosts.contains(host) ? afterJoin(path) : nil
        }
        guard schemes.contains(scheme) else { return nil }
        // `waves://join/x` has `join` as the host; `waves:///join/x` has none.
        if host == "join" { return path == "/" ? "" : String(path.dropFirst()) }
        if host.isEmpty { return afterJoin(path) }
        return nil
    }

    /// Decoded and trimmed; nil rather than empty. A malformed escape keeps the raw text.
    private static func clean(_ raw: String?) -> String? {
        guard let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty
        else { return nil }
        guard let decoded = trimmed.removingPercentEncoding else { return trimmed }
        let result = decoded.trimmingCharacters(in: .whitespacesAndNewlines)
        return result.isEmpty ? nil : result
    }
}
