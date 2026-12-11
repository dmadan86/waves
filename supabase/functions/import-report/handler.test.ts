/**
 * import-report with stubbed Supabase and R2: auth, the size cap, type checks,
 * the rate limit, dedupe by hash, server-side redaction, and the admin actions.
 */

import { describe, expect, it, vi } from 'vitest';

import { HttpError } from '../_shared/auth.ts';
import {
  adminAuthorised,
  DOWNLOAD_TTL_SECONDS,
  handleImportReport,
  MAX_BODY_BYTES,
  type Deps,
} from './handler.ts';

const ME = '11111111-1111-4111-8111-111111111111';
const REPORT = '22222222-2222-4222-8222-222222222222';
const SERVICE_KEY = 'service-role-key';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const text64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const PDF = b64(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]));

function makeDeps(
  over: {
    user?: string | null;
    created?: Record<string, unknown> | null;
    rateLimit?: () => Promise<void>;
    putStatus?: number;
    configured?: boolean;
    caller?: boolean;
    env?: Record<string, string>;
  } = {},
) {
  const rpc = vi.fn(async (name: string, _args?: Record<string, unknown>) => {
    if (name === 'waves_import_report_create') {
      return {
        data:
          over.created === undefined
            ? { id: REPORT, r2_key: `import-reports/${ME}/${REPORT}.csv`, duplicate: false }
            : over.created,
        error: null,
      };
    }
    if (name === 'waves_admin_import_report') {
      return { data: { id: REPORT, r2_key: `import-reports/${ME}/${REPORT}.pdf` }, error: null };
    }
    if (name === 'waves_admin_import_report_delete') {
      return { data: `import-reports/${ME}/${REPORT}.pdf`, error: null };
    }
    return { data: null, error: null };
  });
  const r2Fetch = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(null, { status: over.putStatus ?? 200 }),
  );
  const sign = vi.fn(async (request: Request) => new Request(`${request.url}&X-Amz-Signature=sig`));
  const rateLimit = vi.fn(over.rateLimit ?? (async () => undefined));
  const user = over.user === undefined ? ME : over.user;
  const deps: Deps = {
    env: (n) => ({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, ...over.env })[n],
    caller:
      over.caller === false
        ? null
        : ({
            auth: {
              getUser: async () =>
                user
                  ? { data: { user: { id: user } }, error: null }
                  : { data: { user: null }, error: { message: 'bad jwt' } },
            },
          } as unknown as Deps['caller']),
    service: { rpc } as unknown as Deps['service'],
    r2Configured: () => over.configured ?? true,
    r2: () => ({
      client: { sign, fetch: r2Fetch },
      urlFor: (key: string) => `https://r2.test/bucket/${key}`,
    }),
    rateLimit,
  };
  return { deps, rpc, r2Fetch, sign, rateLimit };
}

function req(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://x.test/import-report', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { authorization: 'Bearer user-jwt', ...headers },
  });
}

const csvBody = (over: Record<string, unknown> = {}) => ({
  source: 'statement',
  fileName: '/sdcard/Statement_50100123456789.csv',
  mime: 'text/csv',
  base64: text64('Date,Narration,Amount\n01/10/2026,NEFT 50100123456789 asha@x.com,1500.00\n'),
  redacted: true,
  errorStage: 'parse',
  errorCode: 'errUnknown',
  errorMessage: 'We could not read that layout',
  appVersion: '1.9.0',
  platform: 'android',
  locale: 'en-IN',
  ...over,
});

async function refusal(promise: Promise<Response>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    return error as HttpError;
  }
  throw new Error('expected a refusal');
}

const createArgs = (rpc: ReturnType<typeof makeDeps>['rpc']) =>
  rpc.mock.calls.find((c) => c[0] === 'waves_import_report_create')?.[1] as Record<string, unknown>;

describe('submit', () => {
  it('stores a redacted CSV under the private prefix and records it', async () => {
    const { deps, rpc, r2Fetch, rateLimit } = makeDeps();
    const res = await handleImportReport(req(csvBody()), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'received', id: REPORT });
    expect(rateLimit).toHaveBeenCalledWith(ME);

    const args = createArgs(rpc);
    expect(args).toMatchObject({
      p_profile_id: ME,
      p_source: 'statement',
      p_mime: 'text/csv',
      p_redacted: true,
      p_error_stage: 'parse',
      p_error_code: 'errUnknown',
      p_platform: 'android',
      p_locale: 'en-IN',
      p_ext: 'csv',
    });
    expect(args.p_file_name).toBe('Statement_XXXXXXXXXX6789.csv');
    expect(args.p_sha256).toMatch(/^[0-9a-f]{64}$/);

    const [url, init] = r2Fetch.mock.calls[0]!;
    expect(url).toBe(`https://r2.test/bucket/import-reports/${ME}/${REPORT}.csv`);
    expect(init?.method).toBe('PUT');
    const stored = new TextDecoder().decode(init?.body as Uint8Array);
    expect(stored).not.toContain('50100123456789');
    expect(stored).not.toContain('asha@');
    expect(stored).toContain('1500.00');
    expect(args.p_size_bytes).toBe((init?.body as Uint8Array).length);
  });

  it('stores a PDF as it is, marked not redacted', async () => {
    const { deps, rpc, r2Fetch } = makeDeps();
    const res = await handleImportReport(
      req(csvBody({ mime: 'application/pdf', base64: PDF, fileName: 'stmt.pdf' })),
      deps,
    );
    expect(res.status).toBe(200);
    expect(createArgs(rpc)).toMatchObject({ p_redacted: false, p_ext: 'pdf' });
    expect(Buffer.from(r2Fetch.mock.calls[0]![1]?.body as Uint8Array).toString('base64')).toBe(PDF);
  });

  it('refuses without a signed-in user', async () => {
    const none = makeDeps({ caller: false });
    expect((await refusal(handleImportReport(req(csvBody()), none.deps))).status).toBe(401);
    const bad = makeDeps({ user: null });
    expect((await refusal(handleImportReport(req(csvBody()), bad.deps))).status).toBe(401);
    expect(bad.rateLimit).not.toHaveBeenCalled();
    expect(bad.r2Fetch).not.toHaveBeenCalled();
  });

  it('refuses a body over the cap before reading it', async () => {
    const { deps, rateLimit } = makeDeps();
    const err = await refusal(
      handleImportReport(req(csvBody(), { 'content-length': String(MAX_BODY_BYTES + 1) }), deps),
    );
    expect(err.status).toBe(413);
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it('refuses a decoded file over 10 MB', async () => {
    const { deps, r2Fetch } = makeDeps();
    const big = new Uint8Array(10 * 1024 * 1024 + 1).fill(0x41);
    const err = await refusal(handleImportReport(req(csvBody({ base64: b64(big) })), deps));
    expect(err.status).toBe(413);
    expect(err.code).toBe('FILE_TOO_LARGE');
    expect(r2Fetch).not.toHaveBeenCalled();
  });

  it('refuses a type it does not take, or bytes that do not match the type', async () => {
    const { deps } = makeDeps();
    const xlsx = await refusal(
      handleImportReport(
        req(csvBody({ mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })),
        deps,
      ),
    );
    expect(xlsx.status).toBe(415);
    const fakePdf = await refusal(
      handleImportReport(req(csvBody({ mime: 'application/pdf', base64: text64('hello') })), deps),
    );
    expect(fakePdf.status).toBe(415);
    const binaryCsv = await refusal(
      handleImportReport(
        req(csvBody({ base64: b64(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])) })),
        deps,
      ),
    );
    expect(binaryCsv.status).toBe(415);
    const badSource = await refusal(handleImportReport(req(csvBody({ source: 'bank' })), deps));
    expect(badSource.status).toBe(400);
    const notBase64 = await refusal(handleImportReport(req(csvBody({ base64: '%%%' })), deps));
    expect(notBase64.status).toBe(400);
  });

  it('passes the rate limiter’s refusal through and stores nothing', async () => {
    const { deps, rpc, r2Fetch } = makeDeps({
      rateLimit: async () => {
        throw new HttpError(429, 'RATE_LIMITED', 'Too many');
      },
    });
    const err = await refusal(handleImportReport(req(csvBody()), deps));
    expect(err.status).toBe(429);
    expect(rpc).not.toHaveBeenCalled();
    expect(r2Fetch).not.toHaveBeenCalled();
  });

  it('answers a second send of the same file as a duplicate without storing it again', async () => {
    const { deps, r2Fetch } = makeDeps({ created: { id: REPORT, r2_key: null, duplicate: true } });
    const res = await handleImportReport(req(csvBody()), deps);
    expect(await res.json()).toEqual({ status: 'duplicate', id: REPORT });
    expect(r2Fetch).not.toHaveBeenCalled();
  });

  it('hashes the redacted bytes, so the same file always dedupes', async () => {
    const a = makeDeps();
    const b = makeDeps();
    await handleImportReport(req(csvBody()), a.deps);
    // Already masked on the phone: same bytes after the server's pass.
    const masked = Buffer.from(
      (a.r2Fetch.mock.calls[0]![1]?.body as Uint8Array) ?? new Uint8Array(),
    ).toString('base64');
    await handleImportReport(req(csvBody({ base64: masked })), b.deps);
    expect(createArgs(b.rpc).p_sha256).toBe(createArgs(a.rpc).p_sha256);
  });

  it('takes the row back when R2 refuses the upload', async () => {
    const { deps, rpc } = makeDeps({ putStatus: 500 });
    const err = await refusal(handleImportReport(req(csvBody()), deps));
    expect(err.status).toBe(502);
    expect(rpc).toHaveBeenCalledWith('waves_import_report_forget', { p_id: REPORT });
  });

  it('is unavailable when R2 is not configured, and POST only', async () => {
    const off = makeDeps({ configured: false });
    expect((await refusal(handleImportReport(req(csvBody()), off.deps))).status).toBe(503);
    const { deps } = makeDeps();
    const get = new Request('https://x.test/import-report', { method: 'GET' });
    expect((await refusal(handleImportReport(get, deps))).status).toBe(405);
  });
});

describe('admin actions', () => {
  const admin = { authorization: `Bearer ${SERVICE_KEY}` };

  it('a user JWT cannot download or delete', async () => {
    const { deps, sign } = makeDeps();
    for (const action of ['download', 'delete']) {
      const err = await refusal(handleImportReport(req({ action, id: REPORT }), deps));
      expect(err.status).toBe(401);
    }
    expect(sign).not.toHaveBeenCalled();
  });

  it('download mints a five-minute presigned GET', async () => {
    const { deps, sign } = makeDeps();
    const res = await handleImportReport(req({ action: 'download', id: REPORT }, admin), deps);
    const out = await res.json();
    expect(out.expiresIn).toBe(DOWNLOAD_TTL_SECONDS);
    expect(DOWNLOAD_TTL_SECONDS).toBe(300);
    const signed = sign.mock.calls[0]![0] as Request;
    expect(signed.url).toContain(`import-reports/${ME}/${REPORT}.pdf`);
    expect(new URL(signed.url).searchParams.get('X-Amz-Expires')).toBe('300');
    expect(out.url).toContain('X-Amz-Signature');
  });

  it('delete removes the row, the object, and the queued key', async () => {
    const { deps, rpc, r2Fetch } = makeDeps();
    const res = await handleImportReport(req({ action: 'delete', id: REPORT }, admin), deps);
    expect(await res.json()).toEqual({ deleted: true });
    expect(r2Fetch.mock.calls[0]![1]?.method).toBe('DELETE');
    expect(rpc).toHaveBeenCalledWith('waves_import_report_orphan_clear', {
      p_r2_key: `import-reports/${ME}/${REPORT}.pdf`,
    });
  });

  it('refuses a malformed id', async () => {
    const { deps } = makeDeps();
    const err = await refusal(
      handleImportReport(req({ action: 'download', id: 'x' }, admin), deps),
    );
    expect(err.status).toBe(400);
  });

  it('accepts the dedicated secret only when it is long enough', () => {
    const long = 'a'.repeat(32);
    const env = (n: string) =>
      ({ IMPORT_REPORT_ADMIN_SECRET: long, SUPABASE_SERVICE_ROLE_KEY: 'k' })[n];
    expect(adminAuthorised(`Bearer ${long}`, env)).toBe(true);
    expect(adminAuthorised('Bearer k', env)).toBe(true);
    expect(adminAuthorised('Bearer nope', env)).toBe(false);
    const short = (n: string) => ({ IMPORT_REPORT_ADMIN_SECRET: 'short' })[n];
    expect(adminAuthorised('Bearer short', short)).toBe(false);
    expect(adminAuthorised(null, short)).toBe(false);
  });
});
