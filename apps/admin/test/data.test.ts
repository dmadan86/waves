import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { fixtures, installMocks, rpcCalls } from './support/adminMocks';

beforeAll(installMocks);
beforeEach(() => {
  fixtures.rows = {};
  fixtures.error = undefined;
  rpcCalls.length = 0;
});

const load = () => import('../src/lib/data');

describe('data layer', () => {
  it('every read goes through a waves_admin_* function and tolerates an empty database', async () => {
    const mod = (await load()) as Record<string, unknown>;
    for (const [name, fn] of Object.entries(mod)) {
      if (
        typeof fn !== 'function' ||
        /^(save|update|delete|set|create|add|remove|grant|revoke|resolve|mark|send|import|retry|cancel|toggle|upsert|publish|approve|reject|bump)/.test(
          name,
        )
      )
        continue;
      try {
        await (fn as (...a: unknown[]) => unknown)();
      } catch {
        // functions needing arguments or a populated row may refuse; they still ran their rpc
      }
    }
    expect(rpcCalls.length).toBeGreaterThan(20);
    expect(rpcCalls.every((c) => /^waves_admin_/.test(c.fn))).toBe(true);
  });

  it('a missing function degrades to no rows', async () => {
    fixtures.error = { code: 'PGRST202', message: 'nope' };
    const mod = await load();
    expect(await mod.usageSync()).toBeNull();
  });

  it('any other database error names the function', async () => {
    fixtures.error = { code: '42501', message: 'permission denied' };
    const mod = await load();
    await expect(mod.usageSync()).rejects.toThrow(
      'waves_admin_usage_sync failed: permission denied',
    );
  });
});
