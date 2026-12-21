import { Linking, Platform } from 'react-native';

/** App Store record (`ascAppId` in eas.json) and the Play package. */
const IOS_REVIEW_URL = 'itms-apps://apps.apple.com/app/id6813446645?action=write-review';
const ANDROID_MARKET_URL = 'market://details?id=app.waves.mobile';
const ANDROID_WEB_URL = 'https://play.google.com/store/apps/details?id=app.waves.mobile';

interface StoreReviewModule {
  isAvailableAsync(): Promise<boolean>;
  requestReview(): Promise<void>;
}

/** expo-store-review when this build has it (needs a store build to add), else null. */
export function nativeReviewModule(): StoreReviewModule | null {
  try {
    // shortcut: guarded require, expo-store-review is not installed yet; swap for a plain import once it ships in a native build.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-store-review') as StoreReviewModule;
  } catch {
    return null;
  }
}

/** The system review sheet when available, else the store listing. True when something opened. */
export async function askForStoreReview(): Promise<boolean> {
  const mod = nativeReviewModule();
  try {
    if (mod && (await mod.isAvailableAsync())) {
      await mod.requestReview();
      return true;
    }
  } catch {
    // Fall through to the listing.
  }
  try {
    if (Platform.OS === 'ios') await Linking.openURL(IOS_REVIEW_URL);
    else await Linking.openURL(ANDROID_MARKET_URL).catch(() => Linking.openURL(ANDROID_WEB_URL));
    return true;
  } catch {
    return false;
  }
}
