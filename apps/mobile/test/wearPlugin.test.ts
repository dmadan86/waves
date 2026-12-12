import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { _internals } = require('../plugins/withWavesWear.js');
const {
  WEAR_PACKAGE,
  APPLICATION_ID,
  WEAR_VERSION_CODE_OFFSET,
  MARKER,
  settingsWithInclude,
  buildscriptWithCompose,
  writeWearModule,
  wearVersionCode,
} = _internals as {
  WEAR_PACKAGE: string;
  APPLICATION_ID: string;
  WEAR_VERSION_CODE_OFFSET: number;
  MARKER: string;
  settingsWithInclude: (contents: string) => string;
  buildscriptWithCompose: (contents: string) => string;
  writeWearModule: (projectRoot: string, versionCode?: number, versionName?: string) => void;
  wearVersionCode: (phoneVersionCode: number, override?: string) => number;
};

describe('withWavesWear — versionCode', () => {
  it('defaults to phone + offset and takes a WAVES_WEAR_VERSION_CODE override', () => {
    expect(wearVersionCode(25, '')).toBe(25 + WEAR_VERSION_CODE_OFFSET);
    expect(wearVersionCode(25, '1000026')).toBe(1000026);
    expect(() => wearVersionCode(25, '10e5')).toThrow(/positive integer/);
    expect(() => wearVersionCode(25, '0')).toThrow(/positive integer/);
  });
});

describe('withWavesWear — settings.gradle include', () => {
  it("adds a single include ':wear' and is idempotent", () => {
    const base = "rootProject.name = 'app'\n";
    const once = settingsWithInclude(base);
    expect(once).toContain("include ':wear'");
    expect(once).toContain(MARKER);
    // A second prebuild must not append it again.
    expect(settingsWithInclude(once)).toBe(once);
  });
});

describe('withWavesWear — Compose compiler classpath', () => {
  const root = `buildscript {
    dependencies {
        classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')
    }
}`;

  it('adds the compose-compiler plugin next to kotlin-gradle-plugin, once', () => {
    const once = buildscriptWithCompose(root);
    expect(once).toContain('org.jetbrains.kotlin:compose-compiler-gradle-plugin');
    expect(once).toContain("classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')");
    // Idempotent across prebuilds.
    expect(buildscriptWithCompose(once)).toBe(once);
    // Exactly one insertion.
    expect(once.match(/compose-compiler-gradle-plugin/g)).toHaveLength(1);
  });

  it('also matches the SDK 58 ternary form of the Kotlin classpath line', () => {
    const sdk58 = `buildscript {
  dependencies {
    def kotlinVersion = findProperty('android.kotlinVersion')
    classpath(kotlinVersion ? "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlinVersion" : 'org.jetbrains.kotlin:kotlin-gradle-plugin')
  }
}`;
    const out = buildscriptWithCompose(sdk58);
    expect(out.match(/compose-compiler-gradle-plugin/g)).toHaveLength(1);
    expect(out).toContain("    classpath('org.jetbrains.kotlin:compose-compiler-gradle-plugin:");
  });
});

describe('withWavesWear — emitted :wear module', () => {
  const root = mkdtempSync(join(tmpdir(), 'waves-wear-'));
  writeWearModule(root, 24, '1.3.3');
  const wear = join(root, 'android', 'wear');
  const pkgDir = join(wear, 'src', 'main', 'java', ...WEAR_PACKAGE.split('.'));

  it('writes the module build.gradle, manifest and Kotlin sources', () => {
    expect(existsSync(join(wear, 'build.gradle'))).toBe(true);
    expect(existsSync(join(wear, 'src', 'main', 'AndroidManifest.xml'))).toBe(true);
    for (const file of ['MainActivity.kt', 'WearRelay.kt', 'PhoneListenerService.kt']) {
      expect(existsSync(join(pkgDir, file))).toBe(true);
    }
  });

  it('the build.gradle is a standalone Wear application with the right id', () => {
    const gradle = readFileSync(join(wear, 'build.gradle'), 'utf8');
    expect(gradle).toContain('com.android.application');
    expect(gradle).toContain(`applicationId "${APPLICATION_ID}"`);
    expect(gradle).toContain('play-services-wearable');
    expect(gradle).toContain('androidx.fragment:fragment:1.8.9');
    // Data Layer: same package and same signing cert as the phone app.
    expect(APPLICATION_ID).toBe('app.waves.mobile');
    expect(WEAR_PACKAGE).not.toBe(APPLICATION_ID);
    expect(gradle).toContain("storeFile file('../app/debug.keystore')");
    expect(gradle).toContain("applicationIdSuffix '.debug'");
    expect(gradle).toContain('WAVES_UPLOAD_STORE_FILE');
    // Own version range so the watch and phone AABs never collide in Play.
    expect(gradle).toContain(`versionCode ${24 + WEAR_VERSION_CODE_OFFSET}`);
    expect(gradle).toContain('versionName "1.3.3"');
    expect(gradle).toContain('androidx.wear.compose:compose-navigation:1.4.1');
    // Play requires 35; wear-compose 1.4.1+ survives Wear OS 5's reduce_motion lockdown.
    expect(gradle).toContain('targetSdkVersion 35');
  });

  it('the manifest declares a standalone watch app and the /waves listener', () => {
    const xml = readFileSync(join(wear, 'src', 'main', 'AndroidManifest.xml'), 'utf8');
    expect(xml).toContain('android.hardware.type.watch');
    // Needs the phone, so non-standalone (Play hides wrongly "standalone" apps on untethered watches).
    expect(xml).toMatch(/wearable\.standalone"\s+android:value="false"/);
    expect(xml).toContain('com.google.android.gms.wearable.MESSAGE_RECEIVED');
    expect(xml).toContain('pathPrefix="/waves"');
    // Play review: real launcher icon (copied from the phone at build time), no unused permissions.
    expect(xml).toContain('android:icon="@mipmap/ic_launcher"');
    expect(xml).toContain('android:roundIcon="@mipmap/ic_launcher_round"');
    expect(xml).not.toContain('WAKE_LOCK');
    expect(xml).not.toContain('AD_ID');
    const gradle = readFileSync(join(wear, 'build.gradle'), 'utf8');
    expect(gradle).toContain('include "mipmap-*/ic_launcher*"');
  });

  it('the watch UI survives a missing recogniser and blocks empty adds', () => {
    const ui = readFileSync(join(pkgDir, 'MainActivity.kt'), 'utf8');
    expect(ui).toContain('catch (e: ActivityNotFoundException)');
    expect(ui).toContain('Voice not available on this watch');
    expect(ui).toContain('enabled = amount > 0');
    expect(ui).toContain('TimeText()');
  });

  it('the relay client and phone listener agree on the /waves path', () => {
    const relay = readFileSync(join(pkgDir, 'WearRelay.kt'), 'utf8');
    const listener = readFileSync(join(pkgDir, 'PhoneListenerService.kt'), 'utf8');
    expect(relay).toContain('const val PATH = "/waves"');
    expect(relay).toContain(`package ${WEAR_PACKAGE}`);
    expect(listener).toContain('WearRelay.onMessage');
    // The three intents the phone bridge understands.
    for (const t of ['quickAdd', 'voiceAdd', 'requestRecent']) {
      expect(relay).toContain(`"t", "${t}"`);
    }
    // Quick-add sends what was dialled; the phone scales it for the currency.
    expect(relay).toContain('.put("amount", amount.toString())');
    expect(relay).not.toContain('amountMinor');
    // Intents are persisted before any send, so no phone means queued, not lost.
    expect(relay).toContain('fun enqueue(');
  });
});
