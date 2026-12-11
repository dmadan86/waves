/**
 * Android: use Google Play services' barcode model instead of the copy
 * expo-camera bundles.
 *
 * expo-camera depends on `com.google.mlkit:barcode-scanning`, which ships the
 * model and `libbarhopper_v3.so` inside the app (about 2.5 MB of download per
 * device). The `play-services-mlkit-barcode-scanning` artifact has the same
 * API but keeps the model in Play services, which the app already depends on
 * through the code scanner. So the bundled artifact is excluded and the
 * unbundled one added. The model is fetched at install (the library's manifest
 * declares it); the app also asks for it before opening the camera, see
 * `ensureBarcodeModel` in `src/lib/qrScan.ts`.
 */

const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'waves:unbundled-barcode';

const SNIPPET = `
// ${MARKER} — see plugins/withUnbundledBarcodeScanner.js
configurations.configureEach {
    exclude group: 'com.google.mlkit', module: 'barcode-scanning'
}
dependencies {
    implementation 'com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1'
}
`;

function injectUnbundledBarcode(contents) {
  if (contents.includes(MARKER)) return contents;
  return contents.replace(/\s*$/, '\n') + SNIPPET;
}

module.exports = function withUnbundledBarcodeScanner(config) {
  return withAppBuildGradle(config, (c) => {
    c.modResults.contents = injectUnbundledBarcode(c.modResults.contents);
    return c;
  });
};
module.exports._internals = { injectUnbundledBarcode, MARKER };
