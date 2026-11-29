import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { redirectSystemPath } from '@/app/+native-intent';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { _internals } = require('../plugins/withAssistantShortcuts.js');
const { SHORTCUTS, STRINGS, shortcutsXml, addMetaData, writeNativeSources } = _internals;

describe('withAssistantShortcuts', () => {
  it('links each shortcut to a route the app resolves unchanged', () => {
    for (const s of SHORTCUTS) {
      expect(shortcutsXml('app.waves.mobile')).toContain(`waves:///${s.route}`);
      expect(redirectSystemPath({ path: `waves:///${s.route}`, initial: true })).toBe(
        `waves:///${s.route}`,
      );
      expect(
        redirectSystemPath({ path: `https://app.wavs.co.in/${s.route}`, initial: false }),
      ).toBe(`https://app.wavs.co.in/${s.route}`);
    }
  });

  it('has every string in every language', () => {
    const keys = Object.keys(STRINGS.values).sort();
    for (const dir of ['values-hi', 'values-ta', 'values-ar']) {
      expect(Object.keys(STRINGS[dir]).sort()).toEqual(keys);
    }
  });

  it('adds the manifest meta-data once', () => {
    const manifest: { manifest: { application: { activity: Record<string, unknown>[] }[] } } = {
      manifest: { application: [{ activity: [{ $: { 'android:name': '.MainActivity' } }] }] },
    };
    addMetaData(manifest);
    addMetaData(manifest);
    expect(manifest.manifest.application[0]!.activity[0]!['meta-data']).toHaveLength(1);
  });

  it('writes the xml and strings', () => {
    const root = mkdtempSync(join(tmpdir(), 'waves-assistant-'));
    writeNativeSources(root, 'app.waves.mobile');
    const res = join(root, 'android/app/src/main/res');
    expect(readFileSync(join(res, 'xml/waves_assistant_shortcuts.xml'), 'utf8')).toContain(
      'targetClass="app.waves.mobile.MainActivity"',
    );
    expect(readFileSync(join(res, 'values-ar/waves_assistant_shortcuts.xml'), 'utf8')).toContain(
      '<string',
    );
    // A preview build is app.waves.mobile.preview; its shortcuts must open it, not the store app.
    const preview = readFileSync(
      join(root, 'android/app/src/preview/res/xml/waves_assistant_shortcuts.xml'),
      'utf8',
    );
    expect(preview).toContain('targetPackage="app.waves.mobile.preview"');
    expect(preview).toContain('targetClass="app.waves.mobile.MainActivity"');
    expect(readFileSync(join(res, 'xml/waves_assistant_shortcuts.xml'), 'utf8')).toContain(
      'targetPackage="app.waves.mobile"',
    );
    // Each shortcut has its own icon, and neither borrows the "+" of add-expense.
    const icons = [
      ...readFileSync(join(res, 'xml/waves_assistant_shortcuts.xml'), 'utf8').matchAll(
        /android:icon="@drawable\/(\w+)"/g,
      ),
    ].map((m) => m[1]);
    expect(icons).toEqual(['ic_shortcut_balances', 'ic_shortcut_settle']);
  });
});
