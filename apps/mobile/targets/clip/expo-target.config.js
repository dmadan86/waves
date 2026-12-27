/**
 * The iOS App Clip: join a group from an invite link, see what you owe, settle.
 *
 * A small native SwiftUI target, no React Native (docs/specs/ios-app-clip.md).
 * It is a thin screen over four HTTP calls (invite-accept, Supabase Apple
 * sign-in, /api/clip/summary, waves_record_settlement); all money logic stays on
 * the server.
 *
 * Traps this config avoids:
 *  - `name` is the Xcode target and may not be `Waves`: two `Waves.app` products
 *    break the build (see targets/watch).
 *  - apple-targets defaults `exportJs` to TRUE for clips, which would embed the
 *    whole app's JS bundle and pull every pod in.
 *  - `parent-application-identifiers` is only added when an entitlements object
 *    exists, so it must be given.
 *
 * NEW target: the next EAS iOS build needs the `app.wavs.mobile.clip` App Clip
 * identifier and provisioning profile (owner steps in the spec). Adding it
 * changes the native fingerprint: hold the PR until the next store build.
 *
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: 'clip',
  name: 'WavesClip',
  displayName: 'Waves',
  bundleIdentifier: '.clip',
  icon: '../../assets/images/icon.png',
  deploymentTarget: '16.4',
  exportJs: false,
  frameworks: ['AuthenticationServices', 'StoreKit'],
  entitlements: {
    'com.apple.developer.associated-domains': [
      'appclips:app.openwaves.ai',
      'appclips:app.wavs.co.in',
    ],
    'com.apple.security.application-groups': ['group.app.wavs.mobile'],
    'com.apple.developer.applesignin': ['Default'],
  },
};
