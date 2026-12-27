// Parser self-check for the App Clip. Kept outside targets/clip, because every
// file in that folder is compiled into the clip.
//   swiftc targets/clip/InviteLink.swift scripts/clip-selftest.swift -o /tmp/t && /tmp/t
// Cases mirror apps/mobile/test/qrScan.test.ts.

import Foundation

@main
struct ClipSelfTest {
    static func main() {
        var failures = 0
        func check(_ input: String, _ expected: String?, line: Int = #line) {
            let got = InviteLink.token(from: input)
            if got != expected {
                failures += 1
                print("FAIL line \(line): \(input.debugDescription) -> \(String(describing: got)), want \(String(describing: expected))")
            }
        }
        let h = "https://app.wavs.co.in"
        // query form
        check(" \(h)/join?token=abc123 ", "abc123")
        check("https://APP.WAVS.CO.IN/join/?token=a%20b", "a b")
        check("waves://join?token=wave-token", "wave-token")
        check("waves:///join?token=triple-slash", "triple-slash")
        // fragment form (what the app paints)
        check("\(h)/join#frag-token", "frag-token")
        check("https://app.openwaves.ai/join#new-domain", "new-domain")
        check(" https://APP.WAVS.CO.IN/join/#a%20b ", "a b")
        check("waves://join#deep-frag", "deep-frag")
        check("waves:///join#triple-frag", "triple-frag")
        // path form
        check("\(h)/join/path-token", "path-token")
        check("\(h)/join/path-token/", "path-token")
        check("waves://join/deep-path", "deep-path")
        check("waves:///join/triple-path", "triple-path")
        // no token / not ours
        check("", nil)
        check("   ", nil)
        check("\(h)/join", nil)
        check("\(h)/join#", nil)
        check("https://evil.example/join#abc", nil)
        check("\(h)/x/join#abc", nil)
        check("\(h)/join/a/b", nil)
        check("waves://evil.example/join#abc", nil)
        check("not a url", nil)
        // disagreeing shapes
        check("\(h)/join?token=EVIL#GENUINE", nil)
        check("\(h)/join?token=abc#token=evil", nil)
        check("\(h)/join/path-token#frag", nil)
        check("\(h)/join/path-token?token=query-token", nil)
        // agreeing shapes
        check("\(h)/join/same?token=same", "same")
        check("\(h)/join?token=same#same", "same")
        check("\(h)/join?token=a%20b#a b", "a b")
        // a shape that cleans away to nothing is absent
        check("\(h)/join?token=%20%20#realtoken", "realtoken")
        check("\(h)/join?token=#realtoken", "realtoken")
        check("\(h)/join?token=abc#", "abc")
        // malformed escapes keep the raw token
        check("\(h)/join?token=%E0%A4%A", "%E0%A4%A")
        check("\(h)/join?token=%E0%A4%A%20", "%E0%A4%A%20")

        if failures > 0 { print("\(failures) failed"); exit(1) }
        print("ok")
    }
}
