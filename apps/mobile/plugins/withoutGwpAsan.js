/**
 * Turn off GWP-ASan, Android's sampled heap checker, for this app.
 *
 * From Android 14 the system switches it on for a small random share of launches. On each sampled
 * free it walks the frame pointers of the current stack, and Hermes runs JavaScript on a stack of
 * its own making: the walk can run off the end of it and kill the app (SIGSEGV in
 * `android_unsafe_frame_pointer_chase`, called from libhermesvm.so), as it did a second after a cold
 * start in the e2e run of 2026-12-26. Try removing this when Hermes no longer uses its own stacks.
 */

const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withoutGwpAsan(config) {
  return withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) application.$['android:gwpAsanMode'] = 'never';
    return mod;
  });
};
