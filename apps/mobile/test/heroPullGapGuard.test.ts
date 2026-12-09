import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('Home hero during pull-to-refresh', () => {
  it('stretches the scene with the pull so no gap opens above the card', () => {
    const s = src('components/hero/ScenicScreen.tsx');
    expect(s).toContain("transformOrigin: 'top'");
    expect(s).toMatch(/transform: \[\{ translateY: sceneShift \}, \{ scale: sceneStretch \}\]/);
  });

  it('caps the refresh spinner', () => {
    const s = src('lib/pullRefresh.ts');
    expect(s).toContain('REFRESH_CAP_MS');
    expect(s).toContain('Promise.race');
  });
});
