/**
 * The nightly sweep deletes files nobody points at any more. A key may be
 * forgotten only once R2 has confirmed the object is gone; the recount beside it
 * trusts R2's size, not the caller's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import { AwsClient } from 'npm:aws4fetch@1';

import { edgeBackend, invoke, SERVICE_KEY, type FakeSupabase } from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const sweep = lastServeHandler();
await import('../storage-recount/index.ts');
const recount = lastServeHandler();

const cron = { Authorization: `Bearer ${SERVICE_KEY}` };

let backend: FakeSupabase;
let r2: string[];
let r2Answer: (url: string) => Response;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  for (const name of ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
    vi.stubEnv(name, name.toLowerCase());
  }
  r2 = [];
  r2Answer = () => new Response(null, { status: 204 });
  vi.spyOn(AwsClient.prototype, 'fetch').mockImplementation((url: string, init?: unknown) => {
    r2.push(`${(init as RequestInit).method} ${new URL(url).pathname}`);
    return Promise.resolve(r2Answer(url));
  });
  for (const name of [
    'waves_storage_orphan_clear',
    'waves_import_report_orphan_clear',
    'waves_company_file_expire_unattached',
    'waves_import_reports_expire',
  ]) {
    backend.rpcs[name] = () => ({ data: null });
  }
  backend.rpcs.waves_storage_expire_pending = () => ({ data: 2 });
  backend.rpcs.waves_company_expire_unattached = () => ({ data: 1 });
  backend.rpcs.waves_storage_orphans = () => ({ data: [] });
  backend.rpcs.waves_import_report_orphans = () => ({ data: [] });
  backend.rpcs.waves_storage_recount = () => ({ data: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the sweep', () => {
  it('forgets a key only when R2 deleted it or never had it', async () => {
    backend.rpcs.waves_storage_orphans = () => ({
      data: ['deleted', 'missing', 'failed'].map((path) => ({ logical_bucket: 'receipts', path })),
    });
    r2Answer = (url) =>
      new Response(null, {
        status: url.endsWith('missing') ? 404 : url.endsWith('failed') ? 503 : 204,
      });
    const { body } = await invoke(sweep, { headers: cron });
    expect(body).toEqual({ expired: 3, deleted: 2 });
    expect(r2).toHaveLength(3);
    expect(backend.callsTo('waves_storage_orphan_clear').map((c) => c.body)).toEqual([
      { p_logical_bucket: 'receipts', p_path: 'deleted' },
      { p_logical_bucket: 'receipts', p_path: 'missing' },
    ]);
  });

  it('never deletes outside import-reports/ for a report', async () => {
    backend.rpcs.waves_import_report_orphans = () => ({
      data: [{ r2_key: 'receipts/somebody.jpg' }, { r2_key: 'import-reports/old one.csv' }],
    });
    expect((await invoke(sweep, { headers: cron })).body.deleted).toBe(1);
    expect(r2).toEqual(['DELETE /r2_bucket/import-reports/old%20one.csv']);
  });

  it('still finishes when the report half is not deployed', async () => {
    delete backend.rpcs.waves_import_reports_expire;
    expect((await invoke(sweep, { headers: cron })).status).toBe(200);
  });

  it('runs only for the scheduler, and only with R2 set up', async () => {
    expect((await invoke(sweep)).status).toBe(401);
    expect((await invoke(sweep, { headers: { Authorization: 'Bearer anon-key' } })).status).toBe(
      401,
    );
    vi.stubEnv('R2_BUCKET', '');
    expect((await invoke(sweep, { headers: cron })).status).toBe(503);
    expect(backend.calls).toHaveLength(0);
  });
});

describe('the recount', () => {
  const file = { bucket: 'trip-photos', path: 'kyoto/1.webp' };

  it('records the size R2 reports, not one it was told', async () => {
    r2Answer = () =>
      new Response(null, { headers: { 'content-length': '4321', 'content-type': 'image/png' } });
    const { body } = await invoke(recount, { headers: cron, body: { ...file, bytes: 1 } });
    expect(body).toEqual({ ok: true, bytes: 4321 });
    expect(backend.callsTo('waves_storage_recount')[0]!.body).toEqual({
      p_logical_bucket: 'trip-photos',
      p_path: 'kyoto/1.webp',
      p_bytes: 4321,
      p_content_type: 'image/png',
    });
  });

  it('records nothing for a missing object, an unknown bucket or a stranger', async () => {
    const wrongBucket = { ...file, bucket: 'backups' };
    expect((await invoke(recount, { headers: cron, body: wrongBucket })).status).toBe(400);
    expect((await invoke(recount, { body: file })).status).toBe(401);
    r2Answer = () => new Response(null, { status: 404 });
    expect((await invoke(recount, { headers: cron, body: file })).status).toBe(404);
    expect(backend.callsTo('waves_storage_recount')).toHaveLength(0);
  });
});
