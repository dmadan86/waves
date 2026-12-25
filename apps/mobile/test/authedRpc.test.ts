import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authedRpc, NO_SESSION } from '../src/lib/backend/index';
import { GROUP_REALTIME_FILTERS, GROUP_REALTIME_TABLES } from '../src/lib/groupRealtimeTables';
import { sourcePath } from './support/sourcePaths';

const state = vi.hoisted(() => ({
  session: null as unknown,
  rpc: vi.fn(async () => ({ data: 'ok', error: null })),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    rpc: state.rpc,
    auth: { getSession: async () => ({ data: { session: state.session } }) },
  },
  supabaseConfigured: true,
  functionsBaseUrl: '',
  peekStoredSession: () => null,
}));

beforeEach(() => {
  state.rpc.mockClear();
  state.session = null;
});

describe('authedRpc', () => {
  it('does not call rpc without a session', async () => {
    const result = await authedRpc('waves_my_plan');
    expect(state.rpc).not.toHaveBeenCalled();
    expect(result).toEqual({ data: null, error: NO_SESSION });
  });

  it('calls rpc once there is a session', async () => {
    state.session = { user: { id: 'u' } };
    const result = await authedRpc('waves_my_plan', { a: 1 });
    expect(state.rpc).toHaveBeenCalledWith('waves_my_plan', { a: 1 });
    expect(result.data).toBe('ok');
  });
});

const GATED = [
  'waves_my_plan',
  'waves_my_credits',
  'waves_my_ads_status',
  'waves_my_profile',
  'waves_my_member_links',
  'waves_generate_my_recurring_expenses',
  'waves_register_device',
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe('signed-out RPC guard', () => {
  it('calls the per-user RPCs only through the wrapper', () => {
    const offenders: string[] = [];
    const src = join(__dirname, '../src');
    for (const path of sources(src)) {
      const file = sourcePath(src, path);
      if (file.endsWith('backend/index.ts')) continue;
      const text = readFileSync(path, 'utf8');
      for (const name of GATED) {
        if (new RegExp(`(?:backend|supabase)\\s*\\.rpc\\(\\s*'${name}'`).test(text)) {
          offenders.push(`${file}: ${name}`);
        }
        if (new RegExp(`\\.rpc\\(\\s*'${name}'`).test(text)) offenders.push(`${file}: ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('gates the e2ee_devices reads on a session', () => {
    const runtime = readFileSync(join(__dirname, '../src/e2ee/runtime.ts'), 'utf8');
    const reads = runtime.match(/\.from\('e2ee_devices'\)/g)?.length ?? 0;
    const guards = runtime.match(/await requireSession\(\); \/\/ no session, no directory read/g);
    expect(guards?.length).toBe(reads);
    const phones = readFileSync(join(__dirname, '../src/app/settings/phones.tsx'), 'utf8');
    expect(phones).toMatch(/enabled: viewerId !== null/);
  });
});

describe('group realtime mapping', () => {
  const root = join(__dirname, '../../../packages/db/prisma');
  const migrations = readdirSync(join(root, 'migrations'))
    .map((d) => join(root, 'migrations', d, 'migration.sql'))
    .flatMap((f) => {
      try {
        return [readFileSync(f, 'utf8')];
      } catch {
        return [];
      }
    })
    .join('\n');

  it.each(GROUP_REALTIME_TABLES)('%s has its filter column and is published', (table) => {
    const column = GROUP_REALTIME_FILTERS[table];
    const create = new RegExp(`CREATE TABLE public\\.${table} \\(([\\s\\S]*?)\\n\\);`).exec(
      migrations,
    );
    expect(create?.[1]).toMatch(new RegExp(`\\b${column} `));
    expect(migrations).toMatch(new RegExp(`'${table}'`));
  });

  it('subscribes only with a session', () => {
    const hooks = readFileSync(join(__dirname, '../src/data/hooks.ts'), 'utf8');
    expect(hooks).toMatch(/isDemoGroupId\(groupId\) \|\| !viewerId\) return;/);
    expect(hooks).toContain('GROUP_REALTIME_FILTERS[table]');
  });
});
