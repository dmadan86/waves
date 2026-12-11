/**
 * iCloud Drive entitlements for the backup provider (iOS).
 *
 * The container must also exist in the Apple Developer portal and be enabled on
 * the App ID's iCloud capability, or signing fails / the container never
 * resolves. `modules/waves-icloud` is the only code that opens it.
 */
const { withEntitlementsPlist } = require('expo/config-plugins');

const CONTAINER = 'iCloud.app.wavs.mobile';

function addICloud(entitlements) {
  const union = (key, value) => [...new Set([...(entitlements[key] ?? []), value])];
  entitlements['com.apple.developer.icloud-container-identifiers'] = union(
    'com.apple.developer.icloud-container-identifiers',
    CONTAINER,
  );
  entitlements['com.apple.developer.ubiquity-container-identifiers'] = union(
    'com.apple.developer.ubiquity-container-identifiers',
    CONTAINER,
  );
  entitlements['com.apple.developer.icloud-services'] = union(
    'com.apple.developer.icloud-services',
    'CloudDocuments',
  );
  return entitlements;
}

const withICloudBackup = (config) =>
  withEntitlementsPlist(config, (mod) => {
    mod.modResults = addICloud(mod.modResults);
    return mod;
  });

module.exports = withICloudBackup;
module.exports._internals = { addICloud, CONTAINER };
