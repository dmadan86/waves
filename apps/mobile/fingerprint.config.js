// The OTA runtime ignores the app's version name and versionCode: a store
// release that changes only those keeps receiving the same OTA updates.
// See scripts/ota-publish.mjs (native-fingerprint.json guard) and docs/ota.md.
/** @type {import('expo/fingerprint').Config} */
const { SourceSkips } = require('expo/fingerprint');

module.exports = {
  sourceSkips:
    SourceSkips.ExpoConfigVersions |
    SourceSkips.ExpoConfigRuntimeVersionIfString |
    // `extra` is read by JS only, and carries the build's git commit, which would
    // otherwise change the fingerprint on every commit and refuse every OTA.
    SourceSkips.ExpoConfigExtraSection |
    SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun,
  // The Wear OS app is a separate AAB, not part of the phone binary, so watch-only
  // edits to this plugin must not refuse phone OTAs. CAUTION: the plugin also edits
  // the phone build (settings.gradle include, root build.gradle Compose classpath);
  // if you change those parts, bump runtimeVersion in app.json by hand.
  // The App Clip's target config is iOS-only, but config plugins count for both
  // platforms; ignoring it keeps the Android fingerprint unchanged.
  ignorePaths: ['plugins/withWavesWear.js', 'targets/clip/expo-target.config.js'],
};
