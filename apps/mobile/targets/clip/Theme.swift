// The clip's one colour file: the calm theme from packages/ui/src/themes.ts
// (light and dark). Views use these names and never write a hex of their own.

import SwiftUI

enum Theme {
    private static func rgb(_ value: UInt32) -> Color {
        Color(
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }

    private static func pair(light: UInt32, dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb(dark)) : UIColor(rgb(light)) })
    }

    static let background = pair(light: 0xF4F4F6, dark: 0x0E0E1A)
    static let surface = pair(light: 0xFFFFFF, dark: 0x16162A)
    static let border = pair(light: 0xE6E6EC, dark: 0x2A2A47)
    static let text = pair(light: 0x14142B, dark: 0xF4F3FF)
    static let textMuted = pair(light: 0x54566B, dark: 0x9E9EB8)
    static let brand = pair(light: 0x0A66C2, dark: 0x70B5F9)
    static let buttonPrimary = rgb(0x0A66C2)
    static let onButtonPrimary = rgb(0xFFFFFF)
    /// Money you owe.
    static let owe = pair(light: 0xBE1E3C, dark: 0xFF7088)
    /// Money owed to you (the app's palette is green-free: blue).
    static let owed = pair(light: 0x2563EB, dark: 0x60A5FA)

    static let radius: CGFloat = 12
    static let gap: CGFloat = 12
}
