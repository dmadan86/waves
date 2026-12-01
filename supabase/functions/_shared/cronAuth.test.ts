import { describe, expect, it } from 'vitest';

import { cronAuthorised } from './cronAuth.ts';

const SERVICE = 'service-role-key';
const CRON = 'c'.repeat(32);
const envOf = (vars: Record<string, string>) => (name: string) => vars[name];

describe('cronAuthorised', () => {
  it('accepts the service key while no CRON_SECRET is set', () => {
    const env = envOf({ SUPABASE_SERVICE_ROLE_KEY: SERVICE });
    expect(cronAuthorised(`Bearer ${SERVICE}`, env)).toBe(true);
  });

  it('accepts only CRON_SECRET once it is set', () => {
    const env = envOf({ SUPABASE_SERVICE_ROLE_KEY: SERVICE, CRON_SECRET: CRON });
    expect(cronAuthorised(`Bearer ${CRON}`, env)).toBe(true);
    expect(cronAuthorised(`Bearer ${SERVICE}`, env)).toBe(false);
  });

  it('ignores a short CRON_SECRET and refuses a missing header or key', () => {
    const short = envOf({ SUPABASE_SERVICE_ROLE_KEY: SERVICE, CRON_SECRET: 'short' });
    expect(cronAuthorised('Bearer short', short)).toBe(false);
    expect(cronAuthorised(null, envOf({ SUPABASE_SERVICE_ROLE_KEY: SERVICE }))).toBe(false);
    expect(cronAuthorised('Bearer ', envOf({}))).toBe(false);
  });
});
