/**
 * Siri / Shortcuts App Intents: "add an expense", "what do I owe", "settle up".
 *
 * An ExtensionKit App Intents extension (`app-intent` in @bacons/apple-targets).
 * Each intent only opens the app at a universal link the app already routes
 * (/capture, /friends, /settle-up) — no data, no App Group, no money movement.
 * See docs/agents/native-assistant-intents.md.
 *
 * NEW target: the next EAS iOS build must create the provisioning profile for
 * `app.wavs.mobile.assistant`. OpenURLIntent needs iOS 18.
 *
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: 'app-intent',
  name: 'WavesAssistant',
  displayName: 'Waves',
  bundleIdentifier: '.assistant',
  deploymentTarget: '18.0',
};
