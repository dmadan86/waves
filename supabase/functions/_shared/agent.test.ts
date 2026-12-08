import { describe, expect, it } from 'vitest';

import { assertNoAgentMutations, checkAgentMayWrite } from './agent.ts';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_');
const req = (claims: object) =>
  new Request('https://fn.example/sync', {
    method: 'POST',
    headers: { Authorization: `Bearer h.${b64(claims)}.s` },
  });

describe('assertNoAgentMutations (sync)', () => {
  it('refuses an assistant token that sends mutations', () => {
    expect(() => assertNoAgentMutations(req({ client_id: 'a' }), 1)).toThrowError(
      expect.objectContaining({ status: 403, code: 'AGENT_USE_EXPENSE_WRITE' }),
    );
  });
  it('lets an assistant pull with no mutations', () => {
    expect(() => assertNoAgentMutations(req({ client_id: 'a' }), 0)).not.toThrow();
  });
  it('lets the app write', () => {
    expect(() => assertNoAgentMutations(req({ sub: 'u' }), 5)).not.toThrow();
  });
});

function caller(rpcs: Record<string, { data?: unknown; error?: { message: string } }>) {
  return {
    rpc: async (name: string) => ({ data: null, error: null, ...rpcs[name] }),
  } as never;
}

describe('checkAgentMayWrite', () => {
  const ok = {
    waves_agent_is_read_only: { data: false },
    waves_company_agent_allowed: { data: true },
  };
  it('passes when neither gate refuses', async () => {
    expect(await checkAgentMayWrite(caller(ok), 'g')).toEqual({ ok: true });
  });
  it('refuses a view-only assistant', async () => {
    const r = await checkAgentMayWrite(
      caller({ ...ok, waves_agent_is_read_only: { data: true } }),
      'g',
    );
    expect(r).toMatchObject({ ok: false, code: 'READ_ONLY_CONNECTION' });
  });
  it('refuses a company the assistant is not bound to', async () => {
    const r = await checkAgentMayWrite(
      caller({ ...ok, waves_company_agent_allowed: { data: false } }),
      'g',
    );
    expect(r).toMatchObject({ ok: false, code: 'COMPANY_AGENT_NOT_ALLOWED' });
  });
  it('skips the company gate without a group', async () => {
    expect(
      await checkAgentMayWrite(caller({ ...ok, waves_company_agent_allowed: { data: false } })),
    ).toEqual({ ok: true });
  });
  it('fails closed when the database errors', async () => {
    const r = await checkAgentMayWrite(
      caller({ waves_agent_is_read_only: { error: { message: 'x' } } }),
    );
    expect(r).toMatchObject({ ok: false, code: 'AGENT_CHECK_FAILED' });
  });
});
