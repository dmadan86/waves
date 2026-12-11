/**
 * Android static shortcuts for "show what I owe" and "settle up".
 *
 * Long-press menu entries (and the surface Google Assistant / Gemini read
 * shortcuts from) that open the app at a deep link it already routes. No data,
 * no money movement. Add-expense already has a dynamic shortcut
 * (src/lib/quickActions.ts); launchers show about four shortcuts, so it is not
 * duplicated here. AppFunctions (the Gemini route) is deliberately NOT built:
 * see docs/agents/native-assistant-intents.md.
 *
 * `android/` is generated, so the xml and strings are emitted here at prebuild.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const SCHEME = 'waves';

/** Build types with their own applicationIdSuffix (see withSideBySideDebug.js). */
const VARIANTS = [
  ['debug', '.debug'],
  ['preview', '.preview'],
];

const SHORTCUTS = [
  {
    id: 'balances',
    route: 'friends',
    icon: 'ic_shortcut_balances',
    short: 'waves_shortcut_balances_short',
    long: 'waves_shortcut_balances_long',
  },
  {
    id: 'settle_up',
    route: 'settle-up',
    icon: 'ic_shortcut_settle',
    short: 'waves_shortcut_settle_short',
    long: 'waves_shortcut_settle_long',
  },
];

/** Resource folder -> strings. English is the default `values`. */
const STRINGS = {
  values: {
    waves_shortcut_balances_short: 'What I owe',
    waves_shortcut_balances_long: 'Show what I owe',
    waves_shortcut_settle_short: 'Settle up',
    waves_shortcut_settle_long: 'Settle up',
  },
  'values-hi': {
    waves_shortcut_balances_short: 'मुझे देना है',
    waves_shortcut_balances_long: 'मुझे कितना देना है',
    waves_shortcut_settle_short: 'हिसाब चुकाएं',
    waves_shortcut_settle_long: 'हिसाब चुकाएं',
  },
  'values-ta': {
    waves_shortcut_balances_short: 'நான் தர வேண்டியது',
    waves_shortcut_balances_long: 'நான் எவ்வளவு தர வேண்டும்',
    waves_shortcut_settle_short: 'கணக்கை தீர்',
    waves_shortcut_settle_long: 'கணக்கை தீர்',
  },
  'values-ar': {
    waves_shortcut_balances_short: 'ما عليّ',
    waves_shortcut_balances_long: 'اعرض ما عليّ',
    waves_shortcut_settle_short: 'تسوية',
    waves_shortcut_settle_long: 'تسوية الحساب',
  },
};

const ESC = { '\\': '\\\\', '&': '&amp;', '<': '&lt;', "'": "\\'" };
const esc = (s) => s.replace(/[\\&<']/g, (c) => ESC[c]);

/** `pkg` names the activity's class; `appId` is the installed package, which a debug or preview build suffixes. */
function shortcutsXml(pkg, appId = pkg) {
  const items = SHORTCUTS.map(
    (s) => `  <shortcut
    android:shortcutId="waves_${s.id}"
    android:enabled="true"
    android:icon="@drawable/${s.icon}"
    android:shortcutShortLabel="@string/${s.short}"
    android:shortcutLongLabel="@string/${s.long}">
    <intent
      android:action="android.intent.action.VIEW"
      android:data="${SCHEME}:///${s.route}"
      android:targetPackage="${appId}"
      android:targetClass="${pkg}.MainActivity" />
  </shortcut>`,
  ).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">\n${items}\n</shortcuts>\n`;
}

function stringsXml(map) {
  const rows = Object.entries(map).map(([k, v]) => `  <string name="${k}">${esc(v)}</string>`);
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${rows.join('\n')}\n</resources>\n`;
}

function addMetaData(manifest) {
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const meta = (activity['meta-data'] ??= []);
  if (!meta.some((m) => m.$['android:name'] === 'android.app.shortcuts')) {
    meta.push({
      $: {
        'android:name': 'android.app.shortcuts',
        'android:resource': '@xml/waves_assistant_shortcuts',
      },
    });
  }
  return manifest;
}

function writeNativeSources(projectRoot, pkg) {
  const res = path.join(projectRoot, 'android', 'app', 'src', 'main', 'res');
  fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
  fs.writeFileSync(path.join(res, 'xml', 'waves_assistant_shortcuts.xml'), shortcutsXml(pkg));
  // withSideBySideDebug installs debug and preview builds as their own packages; a shortcut aimed
  // at the release package would open that app instead, or nothing. A build type's res wins over main.
  for (const [variant, suffix] of VARIANTS) {
    const xml = path.join(projectRoot, 'android', 'app', 'src', variant, 'res', 'xml');
    fs.mkdirSync(xml, { recursive: true });
    fs.writeFileSync(
      path.join(xml, 'waves_assistant_shortcuts.xml'),
      shortcutsXml(pkg, pkg + suffix),
    );
  }
  for (const [dir, map] of Object.entries(STRINGS)) {
    fs.mkdirSync(path.join(res, dir), { recursive: true });
    fs.writeFileSync(path.join(res, dir, 'waves_assistant_shortcuts.xml'), stringsXml(map));
  }
}

module.exports = function withAssistantShortcuts(config) {
  config = withAndroidManifest(config, (cfg) => {
    cfg.modResults = addMetaData(cfg.modResults);
    return cfg;
  });
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const pkg = cfg.android?.package;
      if (!pkg) throw new Error('withAssistantShortcuts: android.package is not set');
      writeNativeSources(cfg.modRequest.projectRoot, pkg);
      return cfg;
    },
  ]);
};

module.exports._internals = {
  SHORTCUTS,
  STRINGS,
  shortcutsXml,
  stringsXml,
  addMetaData,
  writeNativeSources,
};
