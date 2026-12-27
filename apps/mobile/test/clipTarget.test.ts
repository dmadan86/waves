/**
 * Guards for the iOS App Clip (targets/clip, docs/specs/ios-app-clip.md).
 *
 * The clip is compiled outside the JS build, so nothing else notices when its
 * config drifts from the app's: a wrong bundle id or App Group fails only on
 * Apple's side, and an SDK import is size and App Review trouble.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { clipHandoffRoute, parseClipHandoff } from '../src/lib/clipHandoff';

const root = join(__dirname, '..');
const clipDir = join(root, 'targets/clip');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const appJson = JSON.parse(read('app.json')) as {
  expo: {
    ios: {
      bundleIdentifier: string;
      associatedDomains: string[];
      entitlements: Record<string, string[]>;
    };
  };
};
const eas = JSON.parse(read('eas.json')) as {
  build: Record<string, { env?: Record<string, string> }>;
};
const swiftFiles = readdirSync(clipDir).filter((f) => f.endsWith('.swift'));
const config = read('targets/clip/expo-target.config.js');

describe('clip target config', () => {
  it('does not embed the app JS, and is a clip with its own bundle id', () => {
    expect(config).toMatch(/type: 'clip'/);
    expect(config).toMatch(/exportJs: false/);
    expect(config).toMatch(/bundleIdentifier: '\.clip'/);
    // Not `Waves`: two Waves.app products break the build.
    expect(config).not.toMatch(/name: 'Waves'/);
  });

  it('uses the same App Group and associated domain as the app', () => {
    const { ios } = appJson.expo;
    const [group] = ios.entitlements['com.apple.security.application-groups'];
    expect(config).toContain(`'${group}'`);
    expect(read('targets/clip/Backend.swift')).toContain(`appGroup = "${group}"`);
    const clipDomains = ios.associatedDomains.filter((d) => d.startsWith('appclips:'));
    expect(clipDomains).toHaveLength(2);
    for (const domain of clipDomains) {
      expect(config).toContain(`'${domain}'`);
      expect(read('targets/clip/InviteLink.swift')).toContain(`"${domain.slice(9)}"`);
      expect(ios.associatedDomains).toContain(domain.replace('appclips:', 'applinks:'));
    }
    expect(`${ios.bundleIdentifier}.clip`).toBe('app.wavs.mobile.clip');
  });

  it('talks to the same Supabase project, with the same publishable key, as the app', () => {
    const env = Object.values(eas.build).find((b) => b.env?.EXPO_PUBLIC_SUPABASE_URL)?.env ?? {};
    const backend = read('targets/clip/Backend.swift');
    expect(backend).toContain(`supabaseURL = "${env.EXPO_PUBLIC_SUPABASE_URL}"`);
    expect(backend).toContain(`publishableKey = "${env.EXPO_PUBLIC_SUPABASE_ANON_KEY}"`);
  });

  it('imports only Apple frameworks that ship with the OS (no ads or analytics SDK)', () => {
    const allowed = new Set([
      'SwiftUI',
      'Foundation',
      'UIKit',
      'AuthenticationServices',
      'StoreKit',
      'CryptoKit',
      'Security',
    ]);
    expect(swiftFiles.length).toBeGreaterThan(0);
    for (const file of swiftFiles) {
      for (const [, name] of read(`targets/clip/${file}`).matchAll(/^import (\w+)/gm)) {
        expect(allowed, `${file} imports ${name}`).toContain(name);
      }
    }
  });

  it('keeps hex colours in Theme.swift only', () => {
    for (const file of swiftFiles.filter((f) => f !== 'Theme.swift')) {
      expect(read(`targets/clip/${file}`), file).not.toMatch(/0x[0-9A-Fa-f]{6}/);
    }
  });

  it('is localised in en, ta, hi and ar, every language with the same keys', () => {
    const keys = (lang: string) =>
      [
        ...read(`targets/clip/${lang}.lproj/Localizable.strings`).matchAll(
          /^"((?:[^"\\]|\\.)*)" =/gm,
        ),
      ]
        .map((m) => m[1])
        .sort();
    const en = keys('en');
    expect(en.length).toBeGreaterThan(20);
    for (const lang of ['ta', 'hi', 'ar']) expect(keys(lang)).toEqual(en);
    // Tamil says செயலி for "app".
    expect(read('targets/clip/ta.lproj/Localizable.strings')).toContain('செயலி');
  });

  it('keeps the parser self-test outside the clip folder', () => {
    expect(statSync(join(root, 'scripts/clip-selftest.swift')).isFile()).toBe(true);
    expect(swiftFiles).not.toContain('clip-selftest.swift');
  });
});

describe('clip handoff', () => {
  const GROUP = '7473b904-c06b-490b-97b5-12e4b166db8b';
  const now = 1_800_000_000_000;
  const hint = (at: unknown, groupId: unknown = GROUP) => JSON.stringify({ groupId, at });

  it('opens the group named by a fresh hint', () => {
    expect(parseClipHandoff(hint(now - 1000), now)).toBe(GROUP);
    expect(clipHandoffRoute(GROUP)).toBe(`/group/${GROUP}`);
  });

  it('ignores a missing, malformed, stale or future hint, and anything that is not a group id', () => {
    expect(parseClipHandoff(null, now)).toBeNull();
    expect(parseClipHandoff('', now)).toBeNull();
    expect(parseClipHandoff('not json', now)).toBeNull();
    expect(parseClipHandoff('7', now)).toBeNull();
    expect(parseClipHandoff(hint(now - 15 * 24 * 3600 * 1000), now)).toBeNull();
    expect(parseClipHandoff(hint(now + 60_000), now)).toBeNull();
    expect(parseClipHandoff(hint('x'), now)).toBeNull();
    expect(parseClipHandoff(hint(now, '../settings'), now)).toBeNull();
  });
});
