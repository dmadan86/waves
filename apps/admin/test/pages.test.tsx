import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { fixtures, installMocks } from './support/adminMocks';
import { html } from './support/render';

beforeAll(installMocks);
beforeEach(() => {
  fixtures.rows = {};
  fixtures.error = undefined;
});

const pages = import.meta.glob('../src/app/**/page.tsx');
// Company code is covered by e2e, not unit tests, by owner decision.
const entries = Object.entries(pages).filter(([p]) => !/companies/.test(p));
const ID = '00000000-0000-0000-0000-000000000000';

async function render(load: () => Promise<unknown>, searchParams: Record<string, string> = {}) {
  const mod = (await load()) as { default: (p: unknown) => unknown };
  return html(
    (await mod.default({
      searchParams: Promise.resolve(searchParams),
      params: Promise.resolve({ id: ID }),
    })) as never,
  );
}

describe('admin pages: nothing recorded yet', () => {
  for (const [path, load] of entries) {
    if (path.includes('import-reports/[id]') || path.includes('usage-sync')) continue; // own tests below
    it(path, async () => expect((await render(load)).length).toBeGreaterThan(20));
  }

  it('an unknown import report is a 404', async () => {
    const load = entries.find(([p]) => p.includes('import-reports/[id]'))![1];
    await expect(render(load)).rejects.toThrow('notFound');
  });
});

describe('admin pages: migration not deployed', () => {
  beforeEach(() => {
    fixtures.error = { code: 'PGRST202', message: 'missing' };
  });
  for (const [path, load] of entries) {
    if (path.includes('import-reports/[id]')) continue;
    it(path, async () => {
      // A first-run database is a state the page explains. kpis and releases read tables
      // directly and say which read failed instead; any other crash is a failure.
      const out = await render(load).catch((e: Error) => e.message);
      if (/kpis|releases/.test(path)) expect(out).toMatch(/^<|failed: missing$/);
      else expect(out).toMatch(/^</);
    });
  }
});

describe('usage-sync with data', () => {
  it('shows the headline numbers', async () => {
    fixtures.rows.waves_admin_usage_sync = {
      users: {
        total: 1234,
        new_7d: 5,
        new_30d: 20,
        active_7d: 50,
        active_30d: 100,
        signups_daily: [{ day: '2026-12-01', count: 3 }],
        by_platform: [{ label: 'android', people: 10 }],
        by_version: [{ label: '1.4.1', people: 10, below_minimum: false }],
        devices_per_user: [{ bucket: '1', people: 9 }],
        min_version: [],
      },
      spaces: {
        created_daily: [{ day: '2026-12-01', group: 1, family: 2, company: 3 }],
        created_total: { group: 11, family: 22, company: 33 },
        active_30d: 7,
        members_distribution: [{ bucket: '2', spaces: 4 }],
      },
      sync: { pushes_daily: [], refusals: [] },
      mailbox: {
        devices_registered: 1,
        people_with_device: 1,
        sent_daily: [],
        sent: 0,
        pending: 0,
        pending_bytes: 0,
        oldest_pending_days: null,
      },
    };
    const load = entries.find(([p]) => p.includes('usage-sync'))![1];
    expect(await render(load)).toContain('1,234');
  });
});
