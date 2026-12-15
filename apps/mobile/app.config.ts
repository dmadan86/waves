/**
 * `app.json` stays the app's description of itself. This file adds the two
 * things that cannot be written down statically, both for the same reason:
 * they name an account that belongs to whoever is building, not to this
 * repository, and hard-coding a placeholder would break `expo prebuild` for
 * anybody who cloned this without one.
 *
 * **Sentry.** Its config plugin uploads source maps during the native build,
 * which is the difference between a stack trace and a column number in a
 * minified bundle. To do that it needs an organisation and a project, so the
 * plugin is added only when the build is actually configured to talk to
 * Sentry. Reporting itself is a separate switch (`EXPO_PUBLIC_SENTRY_DSN`): a
 * build can report crashes without uploading source maps, and reads them
 * minified.
 *
 * **FCM.** Android push goes Waves → Expo → FCM → the phone, and FCM will not
 * issue this app a token unless the binary was built with the Firebase
 * project's `google-services.json` in it. Setting `android.googleServicesFile`
 * is what puts it there. The file is not checked in — this repo is public, and
 * it names a Firebase project only one person should be able to point builds
 * at — so the path is resolved at config time from whichever exists:
 *
 *   1. `GOOGLE_SERVICES_JSON` — an EAS file secret. EAS downloads the file
 *      before the build and sets this to its absolute path.
 *   2. `apps/mobile/google-services.json` — a local copy, for `expo prebuild`
 *      and `expo run:android` on a development machine.
 *
 * And when neither exists, the key is left off entirely. A `googleServicesFile`
 * pointing at a file that is not there fails the build outright, which would
 * mean nobody could build this app until they had a Firebase account. Without
 * the key the app builds and runs; the only thing that does not work is
 * registering for push, and `lib/push.ts` says so in words rather than
 * throwing.
 *
 * Setting the credentials up is a console job — see docs/dev/ops-crash-push-email.md, "Turning on push".
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

/** The FCM config for this build, or nothing if this build has none. */
function googleServicesFile(): string | undefined {
  const fromEas = process.env.GOOGLE_SERVICES_JSON;
  if (fromEas && existsSync(fromEas)) return fromEas;

  const local = resolve(__dirname, 'google-services.json');
  return existsSync(local) ? local : undefined;
}

/**
 * The same file for the other half of the app: iOS wants a plist, and it is
 * not optional there the way it is on Android.
 *
 * `@react-native-firebase/app`'s iOS mod *throws* when `ios.googleServicesFile`
 * is unset — "Path to GoogleService-Info.plist is not defined" — so an iOS
 * build had no way to succeed while only the Android half of this was wired,
 * whatever it had in its secrets. Resolved exactly like the Android one: the
 * EAS file secret first, a local copy second, nothing if this machine has
 * neither.
 */
function googleServicesPlist(): string | undefined {
  const fromEas = process.env.GOOGLE_SERVICES_INFO_PLIST;
  if (fromEas && existsSync(fromEas)) return fromEas;

  const local = resolve(__dirname, 'GoogleService-Info.plist');
  return existsSync(local) ? local : undefined;
}

/**
 * The native Google Maps SDK key for a platform, or nothing when unset.
 *
 * `react-native-maps` with the Google provider needs an API key baked into the
 * native manifest (Android) / Info.plist (iOS) — this is Google's sanctioned
 * path for a mobile Maps key and MUST be locked down in the Cloud Console before
 * release (Android package + SHA-1, iOS bundle id; and the Maps SDK APIs only).
 * The key is not committed — this repo is public — so it is read at config time,
 * a platform-specific var winning over the shared one. With none set the app
 * still builds, but on Android the Maps SDK throws the moment a Google map
 * mounts ("API key not found") and the app dies with it — a release build
 * must have one.
 */
function googleMapsKey(platform: 'android' | 'ios'): string | undefined {
  const perPlatform =
    platform === 'android' ? process.env.GOOGLE_MAPS_ANDROID_KEY : process.env.GOOGLE_MAPS_IOS_KEY;
  return perPlatform || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || undefined;
}

/**
 * The Google sign-in plugin, for iOS builds that have a client id.
 *
 * Two features ride on it — logging in (`lib/nativeIdentity.ts`) and linking
 * Drive for backup (`lib/cloud/nativeGoogle.ts`) — and they share one client
 * id because Google allows exactly one iOS client per bundle id. Either name
 * therefore configures both; the neutral one wins so a build that offers
 * sign-in without backup need not set something called `..._DRIVE_...`.
 *
 * Android needs nothing here: the native module autolinks, and Google matches
 * the app by package name and signing certificate rather than by anything
 * written into the binary. iOS is matched by bundle id instead, and its SDK
 * takes the consent result back through a URL scheme derived from the client
 * id — `123-abc.apps.googleusercontent.com` becomes
 * `com.googleusercontent.apps.123-abc` — which has to be in the Info.plist
 * before the app is built.
 *
 * The plugin is added only when that id is set, because its own validation
 * throws without one, and an unconfigured clone must still be able to prebuild.
 */
function googleSignInPlugin(): [string, { iosUrlScheme: string }] | undefined {
  const iosClientId =
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS ||
    process.env.EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID_IOS;
  if (!iosClientId) return undefined;
  const bare = iosClientId.replace(/\.apps\.googleusercontent\.com$/, '');
  return [
    '@react-native-google-signin/google-signin',
    { iosUrlScheme: `com.googleusercontent.apps.${bare}` },
  ];
}

/**
 * Whether this build declares `android.permission.READ_SMS`.
 *
 * The same one-spelling switch `plugins/withSmsReader.js` reads, recorded into
 * `extra` so the running app can tell without guessing. Asking the native module
 * whether it loaded is not the same question: the module autolinks into every
 * Android build, and a build without the manifest entry would get as far as the
 * system permission dialog before failing — which is precisely the dialog a
 * default build must never show. `src/lib/smsFeature.ts` reads this.
 */
function smsReaderBuild(): boolean {
  return process.env.WAVES_SMS_READER === '1';
}

/**
 * The commit this binary was built from, short form, or null.
 *
 * Two builds of the same version are indistinguishable on a phone — same name,
 * same version, same `versionCode` if nobody thought to bump it — so "is the
 * fix in the build I am holding?" had no answer except to try to reproduce the
 * bug and guess from the result. That is a bad way to find out, and it cost a
 * round of "it is still broken" on a build that did not contain the fix.
 *
 * Read from git at config time, which is where the answer is: `EAS_BUILD_GIT_COMMIT_HASH`
 * on EAS, `git rev-parse` on a development machine, and nothing at all in a
 * tarball with no git directory — in which case the stamp simply shows the
 * version, exactly as before.
 */
function commit(): string | null {
  const fromEas = process.env.EAS_BUILD_GIT_COMMIT_HASH;
  if (fromEas) return fromEas.slice(0, 7);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { execFileSync } = require('node:child_process') as typeof import('node:child_process');
    const hash = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return hash.trim() || null;
  } catch {
    return null;
  }
}

/**
 * The AdMob app ids for the rewarded-ads plugin (`react-native-google-mobile-ads`).
 *
 * `app.json` carries Google's official TEST app ids, so a clone builds and shows
 * test ads. A real build sets `ADMOB_ANDROID_APP_ID` / `ADMOB_IOS_APP_ID` (the
 * `ca-app-pub-…~…` ids from the AdMob console) and they replace the test ones
 * here, at config time. The rewarded ad UNIT ids are not native config: the app
 * reads `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID` / `_IOS` and
 * `EXPO_PUBLIC_ADMOB_NATIVE_ANDROID` / `_IOS` at runtime. A new native
 * build is needed when the app ids change, never for the unit ids.
 */
function withAdMobAppIds(config: ExpoConfig): ExpoConfig {
  const androidAppId = process.env.ADMOB_ANDROID_APP_ID?.trim();
  const iosAppId = process.env.ADMOB_IOS_APP_ID?.trim();
  if (!androidAppId && !iosAppId) return config;
  return {
    ...config,
    plugins: (config.plugins ?? []).map((plugin) => {
      if (!Array.isArray(plugin) || plugin[0] !== 'react-native-google-mobile-ads') return plugin;
      const options = (plugin[1] ?? {}) as Record<string, unknown>;
      return [
        plugin[0],
        {
          ...options,
          ...(androidAppId ? { androidAppId } : {}),
          ...(iosAppId ? { iosAppId } : {}),
        },
      ];
    }),
  };
}

/**
 * Extra hosts that should open this app, from `EXPO_PUBLIC_EXTRA_LINK_HOSTS`
 * (comma-separated, none by default). Each gets the same universal-link and
 * App Link entries as the built-in host; the built-in one stays. Hosts are
 * validated so a typo cannot write a malformed manifest.
 */
function extraLinkHosts(): string[] {
  return (process.env.EXPO_PUBLIC_EXTRA_LINK_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host));
}

function withExtraLinkHostsAndroid(android: ExpoConfig['android']): ExpoConfig['android'] {
  const hosts = extraLinkHosts();
  if (!android?.intentFilters || hosts.length === 0) return android;
  return {
    ...android,
    intentFilters: android.intentFilters.map((filter) =>
      filter.autoVerify === true && Array.isArray(filter.data)
        ? {
            ...filter,
            data: [
              ...filter.data,
              ...hosts.flatMap((host) =>
                (filter.data as { host?: string }[]).map((entry) => ({ ...entry, host })),
              ),
            ],
          }
        : filter,
    ),
  };
}

function withExtraLinkHostsIos(ios: ExpoConfig['ios']): ExpoConfig['ios'] {
  const hosts = extraLinkHosts();
  if (!ios || hosts.length === 0) return ios;
  return {
    ...ios,
    associatedDomains: [
      ...(ios.associatedDomains ?? []),
      ...hosts.flatMap((host) => [`applinks:${host}`, `appclips:${host}`]),
    ],
  };
}

export default ({ config: fromAppJson }: ConfigContext): ExpoConfig => {
  // `app.json` arrives here already parsed, rather than being imported: that is
  // the shape `expo-doctor` recognises as "the dynamic config uses the static
  // one", and importing `./app.json` directly — which worked, and produced
  // identical output — failed that check and read as a project with two
  // configs disagreeing.
  const base = withAdMobAppIds(fromAppJson as ExpoConfig);

  // Which OTA channel this binary asks for (`ota/<runtime>/<channel>/...` in the
  // update bucket). EAS cloud builds name their profile, so a preview build and
  // a store build get different updates; a local build keeps app.json's value.
  const channel =
    process.env.OTA_CHANNEL ||
    process.env.EAS_BUILD_PROFILE ||
    base.updates?.requestHeaders?.['expo-channel-name'] ||
    'production';
  const config: ExpoConfig = {
    ...base,
    updates: {
      ...base.updates,
      requestHeaders: { ...base.updates?.requestHeaders, 'expo-channel-name': channel },
    },
  };

  const services = googleServicesFile();
  const androidBase = services
    ? { ...config.android, googleServicesFile: services }
    : config.android;
  const androidLinked = withExtraLinkHostsAndroid(androidBase);

  const plist = googleServicesPlist();
  const iosBase = withExtraLinkHostsIos(
    plist ? { ...config.ios, googleServicesFile: plist } : config.ios,
  );

  // The native Maps SDK key, when one is set. Android takes it through Expo's
  // own `android.config.googleMaps`, which writes the manifest entry.
  //
  // iOS does not, any more. Expo's `ios.config.googleMapsApiKey` also adds a
  // `react-native-google-maps` pod, which react-native-maps stopped shipping
  // (it is the `react-native-maps/Google` subspec now), so with a key set every
  // iOS prebuild failed at `pod install`. The library's own config plugin does
  // the whole job the current way: the subspec, `GMSApiKey` in the Info.plist,
  // and `GMSServices.provideAPIKey` at launch.
  const androidKey = googleMapsKey('android');
  const withPush: ExpoConfig = {
    ...config,
    extra: { ...config.extra, smsReader: smsReaderBuild(), commit: commit() },
    android: androidKey
      ? {
          ...androidLinked,
          config: { ...androidLinked?.config, googleMaps: { apiKey: androidKey } },
        }
      : androidLinked,
    ios: iosBase,
    // Both keys go to the maps plugin, not only iOS's: on Android it *removes*
    // `com.google.android.geo.API_KEY` from the manifest when it is not handed
    // `androidGoogleMapsApiKey`, undoing the entry `android.config.googleMaps`
    // just wrote — and a Google map with no key does not render blank on
    // Android, it takes the whole app down the moment it mounts.
    //
    // iOS is handed no key on purpose: iOS maps are Apple Maps now, and the
    // plugin only adds the Google Maps iOS SDK subspec (and `GMSApiKey`) when
    // `iosGoogleMapsApiKey` is set. Nothing else on iOS uses that SDK (Google
    // sign-in and Drive are separate pods), so leaving it out drops the pod.
    plugins: androidKey
      ? [...(config.plugins ?? []), ['react-native-maps', { androidGoogleMapsApiKey: androidKey }]]
      : config.plugins,
  };

  const googleSignIn = googleSignInPlugin();
  const withGoogleSignIn: ExpoConfig = googleSignIn
    ? { ...withPush, plugins: [...(withPush.plugins ?? []), googleSignIn] }
    : withPush;

  const organization = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  if (!organization || !project) return withGoogleSignIn;

  return {
    ...withGoogleSignIn,
    plugins: [
      ...(withGoogleSignIn.plugins ?? []),
      [
        '@sentry/react-native/expo',
        { organization, project, url: process.env.SENTRY_URL ?? 'https://sentry.io/' },
      ],
    ],
  };
};
