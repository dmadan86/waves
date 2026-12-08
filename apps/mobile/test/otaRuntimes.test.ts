// ota-runtimes.json drives .github/workflows/ota-release.yml; a typo there only shows up mid-release.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'ota-runtimes.json'), 'utf8')) as Record<
  string,
  { paths?: string[]; deps?: Record<string, string>; platforms: Record<string, { pin?: string }> }
>;
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
};
const current = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo
  .runtimeVersion as string;

describe('ota-runtimes.json', () => {
  it('lists the current runtime unpinned', () => {
    expect(config[current]).toBeDefined();
    for (const p of Object.values(config[current].platforms)) expect(p.pin).toBeUndefined();
  });

  it.each(Object.entries(config))('%s is well formed', (name, rt) => {
    expect(name).toMatch(/^native-\d+$/);
    for (const [platform, { pin }] of Object.entries(rt.platforms)) {
      expect(['android', 'ios']).toContain(platform);
      if (name !== current) {
        expect(pin).toMatch(/^ota-pin\/[\w.-]+$/);
        expect(rt.paths?.length).toBeGreaterThan(0);
      }
    }
    // Only runs for runtimes older than main: their pinned deps must still be dependencies of the app.
    for (const dep of Object.keys(rt.deps ?? {})) expect(pkg.dependencies[dep]).toBeDefined();
    // Paths are repo-relative; at least the directory/file must exist on main (a pin may delete inside it).
    for (const path of rt.paths ?? []) expect(existsSync(join(root, '../..', path))).toBe(true);
  });
});
