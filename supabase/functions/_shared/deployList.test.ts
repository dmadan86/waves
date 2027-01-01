/**
 * `pnpm edge:deploy`, and the Edge deploy workflow's "all", deploy exactly the
 * names in the root package.json script. A function missing from it keeps
 * running its old code in production and nothing says so: `revenuecat-webhook`
 * and `admob-ssv` were left out from the day they were written.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

/** Functions deliberately not deployed with the rest: name → the reason. */
const NOT_DEPLOYED: Readonly<Record<string, string>> = {
  'business-receipt-parse': 'the Business app has no bill scan at launch',
  'business-voice-stream': 'the Business app hears speech on the device at launch',
};

/** Functions a server without a Supabase session calls; each checks its own secret or signature. */
const WEBHOOKS = [
  'admob-ssv',
  'auth-email-send',
  'business-revenuecat-webhook',
  'business-voice-stream',
  'email-events',
  'email-unsubscribe',
  'otp-send',
  'revenuecat-webhook',
  'telegram-bot',
];

const functionsDir = new URL('supabase/functions/', ROOT);
const folders = readdirSync(functionsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !/^[_.]/.test(entry.name))
  .map((entry) => entry.name)
  .filter((name) => existsSync(fileURLToPath(new URL(`${name}/index.ts`, functionsDir))))
  .sort();

/** Split the way .github/workflows/edge-deploy.yml does. */
const script = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts[
  'edge:deploy'
]!;
const argument = script.split('functions deploy ')[1]!;
const listed = argument.trim().split(/\s+/);

describe('the edge:deploy list', () => {
  it('names every function, or says why not', () => {
    expect(folders.length).toBeGreaterThan(30);
    expect([...listed, ...Object.keys(NOT_DEPLOYED)].sort()).toEqual(folders);
    for (const reason of Object.values(NOT_DEPLOYED)) expect(reason.trim()).not.toBe('');
  });

  it('holds only names, which is all the deploy workflow accepts', () => {
    expect(argument).toMatch(/^[a-z0-9 -]+$/);
    expect(listed.filter((name) => name.startsWith('-'))).toEqual([]);
  });

  it('is the list the production health probe checks', () => {
    const probe = read('apps/agent-mcp/scripts/health-probe.ts');
    const block = /const FUNCTIONS = \[([^\]]*)\]/.exec(probe)![1]!;
    const probed = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
    expect(probed.sort()).toEqual([...listed].sort());
  });

  // Phones ask for updates before anybody has signed in.
  it.each([...WEBHOOKS, 'ota', 'business-ota'])(
    '%s is deployed without the gateway JWT check',
    (name) => {
      const config = read('supabase/config.toml');
      const section = config.split(`\n[functions.${name}]`)[1]?.split('\n[')[0] ?? '';
      expect(section).toMatch(/^verify_jwt = false\s*$/m);
    },
  );
});
