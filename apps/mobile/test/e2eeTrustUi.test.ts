import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('E2EE trust UI resilience', () => {
  it('caches the flag decision for both registration and mailbox checks, including disabled reads', () => {
    const runtime = read('../src/e2ee/runtime.ts');
    expect(runtime).toMatch(/V3_FLAG_TTL_MS = 60_000/);
    expect(runtime.match(/readV3Enabled\(profileId\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(runtime).toMatch(
      /v3FlagSnapshot = \{ profileId, enabled, expiresAt: Date\.now\(\) \+ V3_FLAG_TTL_MS \}/,
    );
    expect(runtime).toMatch(
      /catch \{\s*\/\/ A transient flag read keeps this session on the legacy path/,
    );
  });

  it('keeps action errors and query failures visible and gives the approval input a name', () => {
    const phones = read('../src/app/settings/phones.tsx');
    expect(phones).toMatch(/trust\.isError[\s\S]*trustLoadFailed[\s\S]*trust\.refetch\(\)/);
    expect(phones).toMatch(/accessibilityLabel=\{t\.e2eeTrust\.typeDigitsInput\}/);
    expect(phones).toMatch(/approveTarget && trustError/);
    expect(phones).toMatch(/\{trustError \? <Text tone="muted">\{trustError\}<\/Text> : null\}/);
    expect(phones).toMatch(/formatSafetyNumber\(state\.ownDevice\.fingerprint\.digits\)/);
    expect(phones).toMatch(/formatSafetyNumber\(safetyTarget\.number\)/);
  });

  it('lets React Query retain the last successful key warning when a refresh fails', () => {
    const banner = read('../src/components/KeyChangedBanner.tsx');
    expect(banner).toMatch(/queryFn: \(\) => getTrustState\(groupId\)/);
    expect(banner).not.toMatch(/getTrustState\(groupId\)\.catch\(\(\) => null\)/);
  });
});
