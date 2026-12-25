// Metro configuration.
//
// This exists for one reason: Sentry source maps. `getSentryExpoConfig` is
// Expo's own `getDefaultConfig` with two things added — a debug ID stamped into
// every bundle and its source map so a minified production stack trace can be
// symbolicated, and a serializer that uploads those maps at build time. Without
// it, crashes from a release build arrive as unreadable one-letter frames.
//
// It is a drop-in for `expo/metro-config`: same monorepo detection, same
// defaults. The only options set are ours —
//
//   includeWebReplay: false
//     Session replay is not part of this app's Sentry setup (see
//     `src/lib/observability.ts` — crash and session tracking only, and a
//     screen here is a full view of someone's ledger). There is a web target
//     (`app.json` output: static), so without this the web bundle would pull
//     the replay packages for a feature that is deliberately off.
//
// Reporting itself is still gated on `EXPO_PUBLIC_SENTRY_DSN`, and source-map
// upload on `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` at build time
// (see `app.config.ts`). A clone with none of those set bundles exactly as
// before — this config changes how the bundle is built, not whether anything
// is sent.

const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname, { includeWebReplay: false });

// The Blue Manta's 3D model (a .glb) is bundled as an asset, read at runtime with expo-asset.
config.resolver.assetExts.push('glb');

// Size: expo-router's NativeTabs (not used here, the app has its own tab bar)
// imports expo-symbols, which bundles the ~1 MB Material Symbols font into
// every Android build. Resolve that font to an empty module so it is not
// shipped; nothing here renders an expo-symbols icon on Android.
// Size: the full Ionicons and MaterialCommunityIcons fonts are ~1.7 MB; Android
// gets subsets holding only the glyphs the code names (scripts/subset-icon-fonts.mjs,
// guarded by test/iconFontSubset.test.ts). Codepoints are unchanged.
const path = require('path');
const ICON_FONTS = /Fonts\/(Ionicons|MaterialCommunityIcons)\.ttf$/;
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'android') {
    if (moduleName.startsWith('@expo-google-fonts/material-symbols')) return { type: 'empty' };
    const font = ICON_FONTS.exec(moduleName);
    if (font) {
      return {
        type: 'sourceFile',
        filePath: path.join(__dirname, 'assets/icon-fonts', `${font[1]}.ttf`),
      };
    }
  }
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

// Startup: inline requires. A module is evaluated where it is first used instead of at the top of
// every file that imports it, so the ~90 modules the root layout imports (prompts, sheets, sync,
// observability extras) no longer all run before the first frame. Bare side-effect imports
// (`import './polyfills'`, gesture-handler, Sentry init) have no binding to inline and stay eager.
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const base = getTransformOptions ? await getTransformOptions(...args) : {};
  return { ...base, transform: { ...base.transform, inlineRequires: true } };
};

module.exports = config;
