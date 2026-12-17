/**
 * Coverage for r2-sign, the only door between the app and Cloudflare R2 (A44).
 *
 * The handler is a pure function over injected boundaries (two Supabase clients,
 * an R2 client, an object-URL builder), so these tests drive it with hand-rolled
 * mocks and assert on status codes and the calls it makes to R2 — no Deno, no
 * network, no bucket. The cases that matter most and had no coverage before:
 *
 *   • input validation — bad bucket / path / content-type / oversize → a
 *     deterministic 4xx, never a 500;
 *   • the reservation lifecycle — a `put` reserves space, and a failed `commit`
 *     releases that reservation and deletes the orphaned object;
 *   • the cap and paid-gate error mapping (402 / 413 / 415 / 429).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  handleR2Sign,
  cancelRefused,
  locate,
  storageCapError,
  readBucket,
  readObjectKey,
  readPath,
  receiptExpenseId,
  type R2SignDeps,
} from './handler.ts';

/** A `.from(table)` query builder: every filter returns itself; the terminals resolve. */
function chain(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'is', 'gt', 'lt', 'order', 'limit']) {
    builder[method] = () => builder;
  }
  builder.maybeSingle = () => Promise.resolve(result);
  builder.single = () => Promise.resolve(result);
  return builder;
}

type RpcResult = { data?: unknown; error?: { message: string } | null };

interface ClientOptions {
  user?: { id: string } | null;
  rpc?: Record<string, RpcResult>;
  from?: Record<string, { data: unknown; error: unknown }>;
  storage?: {
    createSignedUrl?: { data: { signedUrl: string } | null; error: unknown };
  };
}

/** A Supabase client mock covering the `auth` / `rpc` / `from` / `storage` surface. */
function client(options: ClientOptions = {}) {
  const rpc = vi.fn((name: string) => {
    const result = options.rpc?.[name] ?? { data: null, error: null };
    return Promise.resolve(result);
  });
  const remove = vi.fn(() => {
    const p = Promise.resolve({ data: null, error: null });
    return Object.assign(p, { catch: (fn: () => void) => (fn(), p) });
  });
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: options.user === undefined ? { id: 'user-1' } : options.user },
        error: null,
      }),
    },
    rpc,
    from: vi.fn((table: string) => chain(options.from?.[table] ?? { data: null, error: null })),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn().mockResolvedValue(
          options.storage?.createSignedUrl ?? {
            data: { signedUrl: 'https://old/x' },
            error: null,
          },
        ),
        remove,
      })),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function headResponse(ok: boolean, contentLength = '0') {
  return new Response(null, {
    status: ok ? 200 : 404,
    headers: { 'content-length': contentLength },
  });
}

interface DepsOptions {
  caller?: ReturnType<typeof client>;
  service?: ReturnType<typeof client>;
  sign?: ReturnType<typeof vi.fn>;
  r2fetch?: ReturnType<typeof vi.fn>;
}

/** The injected boundaries, with spies the tests can assert on. */
function makeDeps(options: DepsOptions = {}) {
  const caller = options.caller ?? client();
  const service = options.service ?? client();
  const sign = options.sign ?? vi.fn().mockResolvedValue({ url: 'https://r2.example/signed' });
  const r2fetch = options.r2fetch ?? vi.fn().mockResolvedValue(headResponse(true, '1024'));
  const r2Client = { sign, fetch: r2fetch };
  const deps: R2SignDeps = {
    asCaller: () => caller,
    asService: () => service,
    r2: () => ({ client: r2Client }),
    objectUrl: (bucket, path) => `https://r2.example/bucket/${bucket}/${path}`,
  };
  return { deps, caller, service, sign, r2fetch };
}

function post(body: unknown, init: RequestInit = {}) {
  return new Request('https://fn.example/r2-sign', {
    method: 'POST',
    headers: { Authorization: 'Bearer jwt' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  });
}

/** A caller who is a live member of `group-1` and passes the paid gate. */
function memberCaller() {
  return client({
    user: { id: 'user-1' },
    rpc: {
      waves_my_member_id: { data: 'member-1' },
      waves_can_upload_group_photo: { data: true },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('pure input validation', () => {
  it('readBucket accepts a known logical bucket and rejects an unknown one', () => {
    expect(readBucket('receipts')).toBe('receipts');
    expect(() => readBucket('secrets')).toThrowError(/Unknown storage bucket/);
    expect(() => readBucket(42)).toThrowError(/Unknown storage bucket/);
  });

  it.each([
    ['', 'empty'],
    ['a'.repeat(513), 'too long'],
    ['/leading', 'leading slash → empty first segment'],
    ['a//b', 'empty middle segment'],
    ['a/../b', 'parent traversal'],
    ['a/./b', 'current-dir segment'],
    [42, 'not a string'],
  ])('readPath rejects %j (%s)', (value) => {
    expect(() => readPath(value)).toThrowError(/path/i);
  });

  it('readPath accepts an ordinary key', () => {
    expect(readPath('group-1/receipt.webp')).toBe('group-1/receipt.webp');
  });

  it('locate reads the group/owner out of a personal vs group receipt path', () => {
    expect(locate('receipts', 'group-1/x')).toEqual({ groupId: 'group-1', ownerSegment: null });
    expect(locate('receipts', 'personal/user-1/x')).toEqual({
      groupId: null,
      ownerSegment: 'user-1',
    });
    expect(locate('avatars', 'user-1/a.webp')).toEqual({ groupId: null, ownerSegment: 'user-1' });
  });
});

describe('request-level guards', () => {
  it('405s a non-POST request', async () => {
    const { deps } = makeDeps();
    const response = await handleR2Sign(
      new Request('https://fn.example/r2-sign', { method: 'GET' }),
      deps,
    );
    expect(response.status).toBe(405);
  });

  it('401s when the caller resolves to no user', async () => {
    const { deps } = makeDeps({ caller: client({ user: null }) });
    const response = await handleR2Sign(post({ action: 'put', bucket: 'receipts' }), deps);
    expect(response.status).toBe(401);
  });

  it('turns a malformed JSON body into a 400, not a 500', async () => {
    const { deps } = makeDeps();
    const response = await handleR2Sign(post('{not json'), deps);
    // Empty body → no bucket → BAD_BUCKET 400. The point is a deterministic 4xx.
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_BUCKET');
  });

  it('rejects an unknown bucket with 400 BAD_BUCKET', async () => {
    const { deps } = makeDeps();
    const response = await handleR2Sign(post({ action: 'put', bucket: 'nope', path: 'x' }), deps);
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_BUCKET');
  });

  it('rejects a traversal path with 400 BAD_PATH', async () => {
    const { deps } = makeDeps();
    const response = await handleR2Sign(
      post({ action: 'put', bucket: 'receipts', path: 'group-1/../secret' }),
      deps,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_PATH');
  });

  it('rejects an unknown action with 400 BAD_ACTION', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(
      post({ action: 'frobnicate', bucket: 'receipts', path: 'group-1/x' }),
      deps,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_ACTION');
  });
});

describe('put — reserve a presigned upload', () => {
  const body = (extra: Record<string, unknown> = {}) => ({
    action: 'put',
    bucket: 'receipts',
    path: 'group-1/r.webp',
    contentType: 'image/webp',
    contentLength: 1024,
    ...extra,
  });

  it('reserves space and returns a signed PUT URL on the happy path', async () => {
    const service = client({ rpc: { waves_storage_reserve: { data: null, error: null } } });
    const { deps, sign } = makeDeps({ caller: memberCaller(), service });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toMatchObject({ method: 'PUT', headers: { 'content-type': 'image/webp' } });
    expect(json.url).toContain('https://r2.example/signed');
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_reserve',
      expect.objectContaining({ p_bytes: 1024, p_path: 'group-1/r.webp' }),
    );
    expect(sign).toHaveBeenCalledOnce();
    // The declared size is bound into the signature, so R2 refuses a bigger body.
    expect(sign.mock.calls[0][1].headers).toMatchObject({ 'content-length': '1024' });
    expect(json.headers).not.toHaveProperty('content-length');
  });

  it('rejects a missing / non-positive contentLength with 400 BAD_LENGTH', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(post(body({ contentLength: 0 })), deps);
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_LENGTH');
  });

  it('rejects an oversize declared length with 413 TOO_LARGE', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(post(body({ contentLength: 13 * 1024 * 1024 })), deps);
    expect(response.status).toBe(413);
    expect((await response.json()).code).toBe('TOO_LARGE');
  });

  it('rejects a disallowed content-type with 415 BAD_CONTENT_TYPE', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(post(body({ contentType: 'image/svg+xml' })), deps);
    expect(response.status).toBe(415);
    expect((await response.json()).code).toBe('BAD_CONTENT_TYPE');
  });

  it('maps a STORAGE_CAP reservation failure to 402', async () => {
    const service = client({
      rpc: { waves_storage_reserve: { data: null, error: { message: 'STORAGE_CAP exceeded' } } },
    });
    const { deps } = makeDeps({ caller: memberCaller(), service });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(402);
    expect((await response.json()).code).toBe('STORAGE_CAP');
  });

  // A payment can carry several proofs, and every one is charged to the uploader
  // like any other image: a free account out of storage is refused the next one
  // with the 402 the app turns into its upgrade prompt, and nothing is signed.
  it('refuses another settlement proof with 402 STORAGE_CAP when the free quota is full', async () => {
    const caller = client({
      user: { id: 'user-1' },
      rpc: { waves_my_member_id: { data: 'member-1' }, waves_is_settlement_party: { data: true } },
    });
    const service = client({
      rpc: { waves_storage_reserve: { data: null, error: { message: 'STORAGE_CAP' } } },
      from: { settlements: { data: { group_id: 'group-1' }, error: null } },
    });
    const { deps, sign } = makeDeps({ caller, service });
    const response = await handleR2Sign(
      post(
        body({
          bucket: 'settlement-proofs',
          subjectId: 'settle-1',
          path: 'settle-1/second.webp',
        }),
      ),
      deps,
    );
    expect(response.status).toBe(402);
    expect((await response.json()).code).toBe('STORAGE_CAP');
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_reserve',
      expect.objectContaining({ p_logical_bucket: 'settlement-proofs', p_group_id: 'group-1' }),
    );
    expect(sign).not.toHaveBeenCalled();
  });

  it('maps a STORAGE_TOO_MANY_PENDING reservation failure to 429', async () => {
    const service = client({
      rpc: {
        waves_storage_reserve: { data: null, error: { message: 'STORAGE_TOO_MANY_PENDING' } },
      },
    });
    const { deps } = makeDeps({ caller: memberCaller(), service });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(429);
    expect((await response.json()).code).toBe('TOO_MANY_PENDING');
  });

  it('does not sign anything when reservation fails', async () => {
    const service = client({
      rpc: { waves_storage_reserve: { data: null, error: { message: 'STORAGE_CAP' } } },
    });
    const { deps, sign } = makeDeps({ caller: memberCaller(), service });
    await handleR2Sign(post(body()), deps);
    expect(sign).not.toHaveBeenCalled();
  });
});

describe('storageCapError', () => {
  it('keeps the STORAGE_CAP code for both ceilings, and stops offering an upgrade at the paid one', () => {
    const free = storageCapError('STORAGE_CAP');
    const paid = storageCapError('STORAGE_CAP_PAID: storage limit reached');
    expect([free.status, free.code, paid.status, paid.code]).toEqual([
      402,
      'STORAGE_CAP',
      402,
      'STORAGE_CAP',
    ]);
    expect(free.message).toMatch(/upgrade/);
    expect(paid.message).not.toMatch(/upgrade/);
  });
});

describe('group Photos take a PDF, nothing else new', () => {
  const put = (bucket: string, contentType: string, path = 'group-1/doc.pdf') =>
    post({ action: 'put', bucket, path, contentType, contentLength: 1024 });

  it('signs a PDF into the Photos bucket', async () => {
    const service = client({ rpc: { waves_storage_reserve: { data: null, error: null } } });
    const { deps } = makeDeps({ caller: memberCaller(), service });
    const response = await handleR2Sign(put('trip-photos', 'application/pdf'), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).headers).toMatchObject({ 'content-type': 'application/pdf' });
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_reserve',
      expect.objectContaining({ p_content_type: 'application/pdf' }),
    );
  });

  it.each([
    ['trip-photos', 'video/mp4'],
    ['trip-photos', 'text/html'],
    ['receipts', 'application/pdf'],
  ])('refuses %s %s with 415', async (bucket, contentType) => {
    const { deps, sign } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(put(bucket, contentType), deps);
    expect(response.status).toBe(415);
    expect((await response.json()).code).toBe('BAD_CONTENT_TYPE');
    expect(sign).not.toHaveBeenCalled();
  });

  it('refuses a PDF thumbnail', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(
      put('trip-photos', 'application/pdf', 'group-1/doc.pdf.thumb.jpg'),
      deps,
    );
    expect(response.status).toBe(415);
  });

  it('checks what actually landed at commit, deleting a disguised upload', async () => {
    const service = client({ rpc: { waves_storage_record: { data: null, error: null } } });
    const r2fetch = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { 'content-length': '2048', 'content-type': 'text/html' },
      }),
    );
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(
      post({
        action: 'commit',
        bucket: 'trip-photos',
        path: 'group-1/doc.pdf',
        contentType: 'application/pdf',
      }),
      deps,
    );
    expect(response.status).toBe(415);
    expect(r2fetch).toHaveBeenCalledWith(expect.stringContaining('group-1/doc.pdf'), {
      method: 'DELETE',
    });
    expect(service.rpc).not.toHaveBeenCalledWith('waves_storage_record', expect.anything());
  });

  it('records a PDF that landed as a PDF', async () => {
    const service = client({ rpc: { waves_storage_record: { data: null, error: null } } });
    const r2fetch = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { 'content-length': '2048', 'content-type': 'application/pdf' },
      }),
    );
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(
      post({
        action: 'commit',
        bucket: 'trip-photos',
        path: 'group-1/doc.pdf',
        contentType: 'application/pdf',
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_record',
      expect.objectContaining({ p_content_type: 'application/pdf', p_bytes: 2048 }),
    );
  });
});

describe('commit — record a landed upload', () => {
  const body = (extra: Record<string, unknown> = {}) => ({
    action: 'commit',
    bucket: 'receipts',
    path: 'group-1/r.webp',
    contentType: 'image/webp',
    ...extra,
  });

  it('records the true HEAD size on the happy path', async () => {
    const service = client({ rpc: { waves_storage_record: { data: null, error: null } } });
    const r2fetch = vi.fn().mockResolvedValue(headResponse(true, '2048'));
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, bytes: 2048 });
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_record',
      expect.objectContaining({ p_bytes: 2048 }),
    );
  });

  it('404s when the object was never uploaded (HEAD not ok)', async () => {
    const r2fetch = vi.fn().mockResolvedValue(headResponse(false));
    const { deps } = makeDeps({ caller: memberCaller(), r2fetch });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe('NOT_UPLOADED');
  });

  it('deletes an over-size object and refuses with 413', async () => {
    const r2fetch = vi.fn().mockResolvedValue(headResponse(true, String(13 * 1024 * 1024)));
    const { deps } = makeDeps({ caller: memberCaller(), r2fetch });
    const response = await handleR2Sign(post(body()), deps);
    expect(response.status).toBe(413);
    // HEAD then DELETE of the oversize object.
    expect(r2fetch).toHaveBeenCalledTimes(2);
    expect(r2fetch.mock.calls[1][1]).toEqual({ method: 'DELETE' });
  });

  it('releases the reservation and deletes the object when record fails (cap boundary)', async () => {
    const service = client({
      rpc: {
        waves_storage_record: { data: null, error: { message: 'STORAGE_CAP breached at commit' } },
        // The release removed a live pending row → the orphan must be deleted.
        waves_storage_release_reservation: { data: true, error: null },
      },
    });
    const r2fetch = vi.fn().mockResolvedValue(headResponse(true, '2048'));
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(post(body()), deps);

    expect(response.status).toBe(402);
    expect((await response.json()).code).toBe('STORAGE_CAP');
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_release_reservation',
      expect.objectContaining({ p_path: 'group-1/r.webp' }),
    );
    // First fetch is the HEAD; the second is the DELETE of the orphaned object.
    expect(r2fetch).toHaveBeenCalledTimes(2);
    expect(r2fetch.mock.calls[1][1]).toEqual({ method: 'DELETE' });
  });

  it('leaves a committed replacement intact when the release removed no pending row', async () => {
    const service = client({
      rpc: {
        waves_storage_record: { data: null, error: { message: 'STORAGE_CAP' } },
        // No pending row was removed → this was a replacement; keep the good copy.
        waves_storage_release_reservation: { data: false, error: null },
      },
    });
    const r2fetch = vi.fn().mockResolvedValue(headResponse(true, '2048'));
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    await handleR2Sign(post(body()), deps);
    // Only the HEAD — no DELETE, because nothing was reserved by this call.
    expect(r2fetch).toHaveBeenCalledTimes(1);
  });
});

describe('release — undo a failed upload', () => {
  it('deletes the R2 object only when a pending reservation was actually removed', async () => {
    const service = client({
      rpc: { waves_storage_release_reservation: { data: true, error: null } },
      // The caller's own reservation: release is the uploader's to make.
      from: { storage_objects: { data: { owner_profile_id: 'user-1' }, error: null } },
    });
    const r2fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(
      post({ action: 'release', bucket: 'receipts', path: 'group-1/r.webp' }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(r2fetch).toHaveBeenCalledWith(expect.any(String), { method: 'DELETE' });
  });

  it('does not touch R2 when there was no pending reservation to remove', async () => {
    const service = client({
      rpc: { waves_storage_release_reservation: { data: false, error: null } },
      // A committed image of the caller's own, which release must leave alone.
      from: { storage_objects: { data: { owner_profile_id: 'user-1' }, error: null } },
    });
    const r2fetch = vi.fn();
    const { deps } = makeDeps({ caller: memberCaller(), service, r2fetch });
    const response = await handleR2Sign(
      post({ action: 'release', bucket: 'receipts', path: 'group-1/r.webp' }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(r2fetch).not.toHaveBeenCalled();
  });
});

describe('authorisation', () => {
  it('403s an outsider trying to write a group receipt (no member row)', async () => {
    const outsider = client({
      user: { id: 'user-1' },
      rpc: { waves_my_member_id: { data: null } },
    });
    const { deps } = makeDeps({ caller: outsider });
    const response = await handleR2Sign(
      post({ action: 'put', bucket: 'receipts', path: 'group-1/r.webp', contentLength: 10 }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_A_MEMBER');
  });

  it('403s writing a personal object under someone else’s owner segment', async () => {
    const caller = client({ user: { id: 'user-1' }, rpc: {} });
    const { deps } = makeDeps({ caller });
    const response = await handleR2Sign(
      post({ action: 'put', bucket: 'captures', path: 'user-999/x', contentLength: 10 }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_OWNER');
  });

  it('403s a group-photo write that fails the paid gate (PHOTO_LOCKED)', async () => {
    const caller = client({
      user: { id: 'user-1' },
      rpc: {
        waves_my_member_id: { data: 'member-1' },
        waves_can_upload_group_photo: { data: false },
      },
    });
    const { deps } = makeDeps({ caller });
    const response = await handleR2Sign(
      post({ action: 'put', bucket: 'group-photos', path: 'group-1/p.webp', contentLength: 10 }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('PHOTO_LOCKED');
  });

  it('400s a restricted write whose key is not scoped to its subject', async () => {
    const { deps } = makeDeps({ caller: memberCaller() });
    const response = await handleR2Sign(
      post({
        action: 'put',
        bucket: 'expense-attachments',
        subjectId: 'exp-1',
        path: 'exp-2/att.webp',
        contentLength: 10,
      }),
      deps,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('BAD_PATH');
  });

  it('403s a restricted read when a visible row is not enough to prove party status', async () => {
    const caller = client({
      user: { id: 'user-1' },
      rpc: {
        waves_my_member_id: { data: 'member-1' },
        waves_is_expense_party: { data: false },
      },
      from: { expense_attachments: { data: { id: 'att-1' }, error: null } },
    });
    const service = client({ from: { expenses: { data: { group_id: 'group-1' }, error: null } } });
    const { deps, sign } = makeDeps({ caller, service });

    const response = await handleR2Sign(
      post({
        action: 'get',
        bucket: 'expense-attachments',
        subjectId: 'exp-1',
        path: 'exp-1/att.webp',
      }),
      deps,
    );

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_A_PARTY');
    expect(sign).not.toHaveBeenCalled();
  });

  it.each([
    ['expense-attachments', 'expenses', 'waves_is_expense_party', 'exp-1', 'exp-1/att.webp'],
    [
      'settlement-proofs',
      'settlements',
      'waves_is_settlement_party',
      'settle-1',
      'settle-1/proof.webp',
    ],
  ])(
    'signs a short-lived restricted read for a party to %s',
    async (bucket, table, partyRpc, subjectId, path) => {
      const caller = client({
        user: { id: 'user-1' },
        rpc: {
          waves_my_member_id: { data: 'member-1' },
          [partyRpc]: { data: true },
        },
        from: {
          [bucket === 'expense-attachments' ? 'expense_attachments' : 'settlement_proofs']: {
            data: { id: 'row-1' },
            error: null,
          },
        },
      });
      const service = client({ from: { [table]: { data: { group_id: 'group-1' }, error: null } } });
      const { deps, sign } = makeDeps({ caller, service });

      const response = await handleR2Sign(post({ action: 'get', bucket, subjectId, path }), deps);

      expect(response.status).toBe(200);
      expect(sign).toHaveBeenCalledOnce();
      const signedRequest = sign.mock.calls[0][0] as Request;
      expect(new URL(signedRequest.url).searchParams.get('X-Amz-Expires')).toBe('60');
    },
  );
});

describe('group objects — only the uploader or an admin may replace or remove', () => {
  /** A member of group-1, optionally an admin of it. */
  function member(id: string, admin = false) {
    return client({
      user: { id },
      rpc: {
        waves_my_member_id: { data: `member-${id}` },
        is_group_admin: { data: admin },
      },
    });
  }

  /**
   * The service view: `owner` is the storage ledger's recorded uploader of the
   * path (null = no row), and `expenseCreator` the member who created the
   * expense a receipt path names (null = no such expense in the group).
   */
  function ledger(owner: string | null, expenseCreator: string | null = null) {
    return client({
      rpc: {
        waves_storage_reserve: { data: null, error: null },
        waves_storage_record: { data: null, error: null },
        waves_storage_release: { data: null, error: null },
        waves_storage_release_reservation: { data: true, error: null },
      },
      from: {
        storage_objects: {
          data: owner === null ? null : { owner_profile_id: owner },
          error: null,
        },
        expenses: {
          data: expenseCreator === null ? null : { created_by: expenseCreator },
          error: null,
        },
      },
    });
  }

  const request = (action: string, bucket = 'receipts', path = 'group-1/exp-1.jpg') =>
    post({
      action,
      bucket,
      path,
      contentType: 'image/jpeg',
      contentLength: 1024,
    });

  /** A kept bill's path: `<groupId>/<expenseId>.jpg`, as `expenseReceiptPath` builds it. */
  const EXPENSE_ID = '6f1c2b1e-9a4d-4c3b-8e2f-0a1b2c3d4e5f';
  const BILL = `group-1/${EXPENSE_ID}.jpg`;

  it.each(['put', 'commit', 'delete', 'release'])(
    'lets the original uploader %s their own receipt',
    async (action) => {
      const { deps } = makeDeps({ caller: member('user-1'), service: ledger('user-1') });
      const response = await handleR2Sign(request(action), deps);
      expect(response.status).toBe(200);
    },
  );

  it.each(['put', 'commit', 'delete', 'release'])(
    'refuses another member who tries to %s it, touching nothing',
    async (action) => {
      const { deps, service, sign, r2fetch } = makeDeps({
        caller: member('user-2'),
        service: ledger('user-1'),
      });
      const response = await handleR2Sign(request(action), deps);
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('NOT_UPLOADER');
      expect(sign).not.toHaveBeenCalled();
      expect(r2fetch).not.toHaveBeenCalled();
      expect(service.rpc).not.toHaveBeenCalled();
    },
  );

  it('refuses another member overwriting an album photo too', async () => {
    const { deps } = makeDeps({ caller: member('user-2'), service: ledger('user-1') });
    const response = await handleR2Sign(request('put', 'trip-photos'), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_UPLOADER');
  });

  it.each(['put', 'delete'])('lets a group admin %s a member’s receipt', async (action) => {
    const { deps, caller } = makeDeps({
      caller: member('admin-1', true),
      service: ledger('user-1'),
    });
    const response = await handleR2Sign(request(action), deps);
    expect(response.status).toBe(200);
    expect(caller.rpc).toHaveBeenCalledWith('is_group_admin', { p_group_id: 'group-1' });
  });

  it('lets any member upload to a path the ledger has no owner for', async () => {
    const { deps, caller, service } = makeDeps({
      caller: member('user-2'),
      service: ledger(null),
    });
    const response = await handleR2Sign(request('put'), deps);
    expect(response.status).toBe(200);
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_reserve',
      expect.objectContaining({ p_profile_id: 'user-2', p_path: 'group-1/exp-1.jpg' }),
    );
    // No owner to protect, so no admin lookup either.
    expect(caller.rpc).not.toHaveBeenCalledWith('is_group_admin', expect.anything());
  });

  it('leaves the shared group cover member-editable', async () => {
    const caller = client({
      user: { id: 'user-2' },
      rpc: {
        waves_my_member_id: { data: 'member-2' },
        waves_can_upload_group_photo: { data: true },
        is_group_admin: { data: false },
      },
    });
    const { deps } = makeDeps({ caller, service: ledger('user-1') });
    const response = await handleR2Sign(request('put', 'group-photos'), deps);
    expect(response.status).toBe(200);
  });

  it('keeps personal files owner-only, with no ledger lookup', async () => {
    const { deps, service } = makeDeps({
      caller: client({ user: { id: 'user-1' } }),
      service: ledger('someone-else'),
    });
    const response = await handleR2Sign(
      post({ action: 'delete', bucket: 'captures', path: 'user-1/c.webp' }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(service.from).not.toHaveBeenCalledWith('storage_objects');
  });

  describe('a bill nobody has kept yet', () => {
    it('refuses a member planting the first bill on somebody else’s expense', async () => {
      const { deps, sign, service } = makeDeps({
        caller: member('user-2'),
        service: ledger(null, 'member-user-1'),
      });
      const response = await handleR2Sign(request('put', 'receipts', BILL), deps);
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('NOT_UPLOADER');
      expect(sign).not.toHaveBeenCalled();
      expect(service.rpc).not.toHaveBeenCalled();
    });

    it('lets the expense’s creator keep its first bill', async () => {
      const { deps, service } = makeDeps({
        caller: member('user-1'),
        service: ledger(null, 'member-user-1'),
      });
      const response = await handleR2Sign(request('put', 'receipts', BILL), deps);
      expect(response.status).toBe(200);
      expect(service.from).toHaveBeenCalledWith('expenses');
      expect(service.rpc).toHaveBeenCalledWith(
        'waves_storage_reserve',
        expect.objectContaining({ p_profile_id: 'user-1', p_path: BILL }),
      );
    });

    it('lets a group admin keep a bill on anybody’s expense', async () => {
      const { deps } = makeDeps({
        caller: member('admin-1', true),
        service: ledger(null, 'member-user-1'),
      });
      const response = await handleR2Sign(request('put', 'receipts', BILL), deps);
      expect(response.status).toBe(200);
    });

    it('lets any member upload a scan under a fresh id no expense carries', async () => {
      const { deps } = makeDeps({
        caller: member('user-2'),
        service: ledger(null, null),
      });
      const response = await handleR2Sign(
        request('put', 'receipts', 'group-1/0b7d6f5e-1c2a-4b3c-9d8e-7f6a5b4c3d2e.webp'),
        deps,
      );
      expect(response.status).toBe(200);
    });
  });

  describe('a legacy object the ledger never recorded', () => {
    it.each([
      ['on somebody else’s expense', BILL, 'member-user-1'],
      ['under no expense', 'group-1/legacy.webp', null],
    ])('refuses a member deleting it (%s)', async (_label, path, creator) => {
      const { deps, service, r2fetch } = makeDeps({
        caller: member('user-2'),
        service: ledger(null, creator),
      });
      const response = await handleR2Sign(request('delete', 'receipts', path), deps);
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('NOT_UPLOADER');
      expect(r2fetch).not.toHaveBeenCalled();
      expect(service.storage.from).not.toHaveBeenCalled();
      expect(service.rpc).not.toHaveBeenCalled();
    });

    it('refuses a member releasing it', async () => {
      const { deps, service } = makeDeps({
        caller: member('user-2'),
        service: ledger(null, null),
      });
      const response = await handleR2Sign(
        request('release', 'trip-photos', 'group-1/photo.webp'),
        deps,
      );
      expect(response.status).toBe(403);
      expect(service.rpc).not.toHaveBeenCalled();
    });

    it('lets a group admin delete it', async () => {
      const { deps, service } = makeDeps({
        caller: member('admin-1', true),
        service: ledger(null, null),
      });
      const response = await handleR2Sign(
        request('delete', 'receipts', 'group-1/legacy.webp'),
        deps,
      );
      expect(response.status).toBe(200);
      expect(service.storage.from).toHaveBeenCalledWith('receipts');
    });
  });
});

describe('receiptExpenseId', () => {
  it('reads the expense id out of a kept bill’s path', () => {
    expect(receiptExpenseId('group-1/6f1c2b1e-9a4d-4c3b-8e2f-0a1b2c3d4e5f.jpg')).toBe(
      '6f1c2b1e-9a4d-4c3b-8e2f-0a1b2c3d4e5f',
    );
  });

  it.each(['group-1/r.webp', 'group-1/a/6f1c2b1e-9a4d-4c3b-8e2f-0a1b2c3d4e5f.jpg', 'x'])(
    'names no expense for %j',
    (path) => {
      expect(receiptExpenseId(path)).toBeNull();
    },
  );
});

describe('thumbnails — `<path>.thumb.jpg`, authorised as their original', () => {
  it('readObjectKey splits a thumbnail key from the path it is authorised on', () => {
    expect(readObjectKey('group-1/r.webp')).toEqual({
      path: 'group-1/r.webp',
      authPath: 'group-1/r.webp',
      isThumb: false,
    });
    expect(readObjectKey('group-1/r.webp.thumb.jpg')).toEqual({
      path: 'group-1/r.webp.thumb.jpg',
      authPath: 'group-1/r.webp',
      isThumb: true,
    });
  });

  it('readObjectKey refuses a thumbnail of a thumbnail and a thumbnail with no base', () => {
    expect(() => readObjectKey('group-1/r.webp.thumb.jpg.thumb.jpg')).toThrowError(/Malformed/);
    expect(() => readObjectKey('group-1/.thumb.jpg')).toThrowError(/Malformed/);
    // The bare suffix names no original, so it is just an ordinary key.
    expect(readObjectKey('.thumb.jpg').isThumb).toBe(false);
  });

  function ledger(owner: string | null) {
    return client({
      rpc: {
        waves_storage_reserve: { data: null, error: null },
        waves_storage_record: { data: null, error: null },
        waves_storage_release: { data: null, error: null },
      },
      from: {
        storage_objects: {
          data: owner === null ? null : { owner_profile_id: owner, path: 'x' },
          error: null,
        },
      },
    });
  }

  function member(id: string) {
    return client({
      user: { id },
      rpc: { waves_my_member_id: { data: `member-${id}` }, is_group_admin: { data: false } },
    });
  }

  const thumbPut = (extra: Record<string, unknown> = {}) =>
    post({
      action: 'put',
      bucket: 'receipts',
      path: 'group-1/r.webp.thumb.jpg',
      contentType: 'image/jpeg',
      contentLength: 20_000,
      ...extra,
    });

  it('lets the uploader of the original put its thumbnail, reserving the thumbnail key', async () => {
    const { deps, service } = makeDeps({ caller: member('user-1'), service: ledger('user-1') });
    const response = await handleR2Sign(thumbPut(), deps);
    expect(response.status).toBe(200);
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_reserve',
      expect.objectContaining({ p_path: 'group-1/r.webp.thumb.jpg', p_bytes: 20_000 }),
    );
  });

  it('refuses a thumbnail for somebody else’s original exactly as it refuses the original', async () => {
    const { deps, sign } = makeDeps({ caller: member('user-2'), service: ledger('user-1') });
    const response = await handleR2Sign(thumbPut(), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_UPLOADER');
    expect(sign).not.toHaveBeenCalled();
  });

  it('caps a thumbnail far below an original, and only takes JPEG', async () => {
    const big = await handleR2Sign(
      thumbPut({ contentLength: 2_000_000 }),
      makeDeps({ caller: member('user-1'), service: ledger('user-1') }).deps,
    );
    expect(big.status).toBe(413);
    const webp = await handleR2Sign(
      thumbPut({ contentType: 'image/webp' }),
      makeDeps({ caller: member('user-1'), service: ledger('user-1') }).deps,
    );
    expect(webp.status).toBe(415);
  });

  it('refuses a group thumbnail read to an outsider of the group', async () => {
    const outsider = client({
      user: { id: 'user-9' },
      rpc: { waves_my_member_id: { data: null } },
    });
    const { deps, sign } = makeDeps({ caller: outsider, service: ledger('user-1') });
    const response = await handleR2Sign(
      post({ action: 'get', bucket: 'receipts', path: 'group-1/r.webp.thumb.jpg' }),
      deps,
    );
    expect(response.status).toBe(403);
    expect(sign).not.toHaveBeenCalled();
  });

  function party(hasRow: boolean) {
    return client({
      user: { id: 'user-1' },
      rpc: { waves_my_member_id: { data: 'member-1' }, waves_is_expense_party: { data: true } },
      from: { expense_attachments: { data: hasRow ? { id: 'att-1' } : null, error: null } },
    });
  }

  it('signs a restricted thumbnail for a party, checking the row of its original', async () => {
    const service = client({
      from: {
        expenses: { data: { group_id: 'group-1' }, error: null },
        storage_objects: { data: { path: 'exp-1/a.webp.thumb.jpg' }, error: null },
      },
    });
    const { deps, sign, caller } = makeDeps({ caller: party(true), service });
    const response = await handleR2Sign(
      post({
        action: 'get',
        bucket: 'expense-attachments',
        subjectId: 'exp-1',
        path: 'exp-1/a.webp.thumb.jpg',
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(caller.from).toHaveBeenCalledWith('expense_attachments');
    const signed = sign.mock.calls[0][0] as Request;
    expect(signed.url).toContain('exp-1/a.webp.thumb.jpg');
  });

  it('answers 404 for a restricted thumbnail that was never uploaded, signing nothing', async () => {
    const service = client({
      from: {
        expenses: { data: { group_id: 'group-1' }, error: null },
        storage_objects: { data: null, error: null },
      },
    });
    const { deps, sign } = makeDeps({ caller: party(true), service });
    const response = await handleR2Sign(
      post({
        action: 'get',
        bucket: 'expense-attachments',
        subjectId: 'exp-1',
        path: 'exp-1/a.webp.thumb.jpg',
      }),
      deps,
    );
    expect(response.status).toBe(404);
    expect(sign).not.toHaveBeenCalled();
  });

  it('removes the thumbnail with its original, from R2 and the ledger', async () => {
    const { deps, r2fetch, service } = makeDeps({
      caller: member('user-1'),
      service: ledger('user-1'),
    });
    const response = await handleR2Sign(
      post({ action: 'delete', bucket: 'receipts', path: 'group-1/r.webp' }),
      deps,
    );
    expect(response.status).toBe(200);
    const deleted = r2fetch.mock.calls
      .filter(([, init]) => (init as { method?: string } | undefined)?.method === 'DELETE')
      .map(([url]) => url);
    expect(deleted).toEqual([
      'https://r2.example/bucket/receipts/group-1/r.webp',
      'https://r2.example/bucket/receipts/group-1/r.webp.thumb.jpg',
    ]);
    expect(service.rpc).toHaveBeenCalledWith('waves_storage_release', {
      p_logical_bucket: 'receipts',
      p_path: 'group-1/r.webp.thumb.jpg',
    });
  });

  it('refuses to commit a thumbnail whose original is gone, deleting what was written', async () => {
    const service = client({
      rpc: { waves_storage_release_reservation: { data: true, error: null } },
      from: { storage_objects: { data: null, error: null } },
    });
    const { deps, r2fetch } = makeDeps({ caller: member('user-1'), service });
    const response = await handleR2Sign(
      post({
        action: 'commit',
        bucket: 'receipts',
        path: 'group-1/r.webp.thumb.jpg',
        contentType: 'image/jpeg',
      }),
      deps,
    );
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe('NO_ORIGINAL');
    expect(r2fetch).toHaveBeenCalledWith(
      'https://r2.example/bucket/receipts/group-1/r.webp.thumb.jpg',
      { method: 'DELETE' },
    );
    expect(service.rpc).not.toHaveBeenCalledWith('waves_storage_record', expect.anything());
  });

  it('commits a thumbnail whose original is recorded', async () => {
    const { deps, service } = makeDeps({ caller: member('user-1'), service: ledger('user-1') });
    const response = await handleR2Sign(
      post({
        action: 'commit',
        bucket: 'receipts',
        path: 'group-1/r.webp.thumb.jpg',
        contentType: 'image/jpeg',
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(service.rpc).toHaveBeenCalledWith(
      'waves_storage_record',
      expect.objectContaining({ p_path: 'group-1/r.webp.thumb.jpg' }),
    );
  });
});

describe('personal receipts are owner-only (personal ledger entries)', () => {
  const MINE = 'personal/user-1/f1.jpg';
  const THEIRS = 'personal/user-2/f1.jpg';
  const paid = () =>
    client({ user: { id: 'user-1' }, rpc: { waves_can_upload_group_photo: { data: true } } });
  const free = () =>
    client({ user: { id: 'user-1' }, rpc: { waves_can_upload_group_photo: { data: false } } });

  it.each(['get', 'delete'])('refuses %s of another person’s personal receipt', async (action) => {
    const { deps, sign, r2fetch } = makeDeps({ caller: paid() });
    const response = await handleR2Sign(post({ action, bucket: 'receipts', path: THEIRS }), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_OWNER');
    expect(sign).not.toHaveBeenCalled();
    expect(r2fetch).not.toHaveBeenCalled();
  });

  it.each(['put', 'commit', 'release'])(
    'refuses %s under another person’s personal prefix',
    async (action) => {
      const { deps, sign } = makeDeps({ caller: paid() });
      const response = await handleR2Sign(
        post({
          action,
          bucket: 'receipts',
          path: THEIRS,
          contentType: 'image/jpeg',
          contentLength: 10,
        }),
        deps,
      );
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('NOT_OWNER');
      expect(sign).not.toHaveBeenCalled();
    },
  );

  it('authorises a thumbnail as its original, so another person’s thumbnail is refused too', async () => {
    const { deps } = makeDeps({ caller: paid() });
    const response = await handleR2Sign(
      post({ action: 'get', bucket: 'receipts', path: 'personal/user-2/f1.jpg.thumb.jpg' }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('NOT_OWNER');
  });

  it('refuses traversal out of the owner prefix', async () => {
    const { deps } = makeDeps({ caller: paid() });
    const response = await handleR2Sign(
      post({ action: 'get', bucket: 'receipts', path: 'personal/user-1/../user-2/f1.jpg' }),
      deps,
    );
    expect(response.status).toBe(400);
  });

  it('keeps writing a personal receipt a paid feature', async () => {
    const { deps, sign } = makeDeps({ caller: free() });
    const response = await handleR2Sign(
      post({
        action: 'put',
        bucket: 'receipts',
        path: MINE,
        contentType: 'image/jpeg',
        contentLength: 10,
      }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('STORAGE_PAID_ONLY');
    expect(sign).not.toHaveBeenCalled();
  });

  it('lets the owner read and delete their own receipt with no group lookup', async () => {
    const { deps, service } = makeDeps({ caller: paid() });
    const got = await handleR2Sign(post({ action: 'get', bucket: 'receipts', path: MINE }), deps);
    expect(got.status).toBe(200);
    const removed = await handleR2Sign(
      post({ action: 'delete', bucket: 'receipts', path: MINE }),
      deps,
    );
    expect(removed.status).toBe(200);
    // Owner-only by path: no uploader or admin lookup is needed (or made).
    expect(service.from).not.toHaveBeenCalledWith('expenses');
    expect(service.rpc).not.toHaveBeenCalledWith('is_group_admin', expect.anything());
  });
});

describe('restricted deletion after soft delete', () => {
  it.each(['settlement-proofs', 'expense-attachments'])(
    'allows only the uploader to remove soft-deleted %s bytes',
    async (bucket) => {
      const proof = bucket === 'settlement-proofs';
      const table = proof ? 'settlement_proofs' : 'expense_attachments';
      const subject = proof ? 'settlements' : 'expenses';
      for (const owner of [true, false]) {
        const caller = client({
          rpc: {
            waves_my_member_id: { data: 'member-1' },
            [proof ? 'waves_is_settlement_party' : 'waves_is_expense_party']: { data: true },
          },
          from: { [subject]: { data: { group_id: 'group-1' }, error: null } },
        });
        const filters: Record<string, unknown> = {};
        const row = {
          select: () => row,
          eq: (key: string, value: unknown) => {
            filters[key] = value;
            return row;
          },
          is: () => {
            throw new Error('soft-deleted rows must remain deletable');
          },
          maybeSingle: async () => ({
            data:
              filters.uploader_member_id === (owner ? 'member-1' : 'member-2')
                ? { id: 'row-1' }
                : null,
            error: null,
          }),
        };
        caller.from.mockImplementation((name: string) =>
          name === table ? row : chain({ data: { group_id: 'group-1' }, error: null }),
        );
        const service = client({
          from: { [subject]: { data: { group_id: 'group-1' }, error: null } },
        });
        const { deps, r2fetch } = makeDeps({ caller, service });
        const response = await handleR2Sign(
          post({ action: 'delete', bucket, subjectId: 'subject-1', path: 'subject-1/proof.webp' }),
          deps,
        );
        expect(response.status).toBe(owner ? 200 : 403);
        if (owner) expect(r2fetch).toHaveBeenCalledWith(expect.any(String), { method: 'DELETE' });
        else expect(r2fetch).not.toHaveBeenCalled();
      }
    },
  );
});

describe('company entry evidence', () => {
  const subjectId = '00000000-0000-4000-8000-000000000001';
  const path = `${subjectId}/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.jpg`;
  const bucket = 'company-entry-images';
  function companyCaller(visible = true, admin = false) {
    return client({
      rpc: {
        waves_can_read_company_entry: { data: visible },
        waves_my_member_id: { data: 'member-1' },
        is_group_admin: { data: admin },
      },
      from: {
        company_entries: { data: visible ? { id: subjectId } : null, error: null },
        company_entry_attachments: { data: visible ? { id: 'attachment' } : null, error: null },
      },
    });
  }
  it.each([false, true])(
    'signs employee/admin reads with 60 second URLs (admin=%s)',
    async (admin) => {
      const env = makeDeps({
        caller: companyCaller(true, admin),
        service: client({
          from: {
            storage_objects: { data: { path }, error: null },
          },
        }),
      });
      expect(
        (await handleR2Sign(post({ action: 'get', bucket, path, subjectId }), env.deps)).status,
      ).toBe(200);
      expect(env.caller.from).toHaveBeenCalledWith('company_entry_attachments');
      expect(env.sign.mock.calls[0][0].url).toContain('X-Amz-Expires=60');
      expect(env.service.storage.from).not.toHaveBeenCalled();
    },
  );
  it.each(['get', 'put', 'commit', 'release', 'delete'])(
    'refuses nonparty %s without accessing bytes',
    async (action) => {
      const env = makeDeps({
        caller: companyCaller(false),
        service: client({
          from: {
            company_entries: { data: { group_id: 'group-1' }, error: null },
          },
        }),
      });
      expect(
        (
          await handleR2Sign(
            post({ action, bucket, path, subjectId, contentLength: 100 }),
            env.deps,
          )
        ).status,
      ).toBe(403);
      expect(env.sign).not.toHaveBeenCalled();
      expect(env.r2fetch).not.toHaveBeenCalled();
    },
  );
  it.each(['employee B', 'outsider', 'former employee', 'demoted admin'])(
    'hides thumbnails from %s',
    async () => {
      const env = makeDeps({ caller: companyCaller(false) });
      expect(
        (
          await handleR2Sign(
            post({ action: 'get', bucket, path: `${path}.thumb.jpg`, subjectId }),
            env.deps,
          )
        ).status,
      ).toBe(403);
      expect(env.sign).not.toHaveBeenCalled();
    },
  );
  it('rechecks live entry and upload owner at commit', async () => {
    const scoped = companyCaller();
    const env = makeDeps({
      caller: scoped,
      service: client({
        from: {
          company_entries: { data: { group_id: 'group-1' }, error: null },
          storage_objects: { data: { owner_profile_id: 'someone-else' }, error: null },
        },
      }),
    });
    expect(
      (await handleR2Sign(post({ action: 'commit', bucket, path, subjectId }), env.deps)).status,
    ).toBe(403);
    expect(env.r2fetch).not.toHaveBeenCalled();
  });
  it('never falls back for a missing or pending company object', async () => {
    const env = makeDeps({ caller: companyCaller() });
    expect(
      (await handleR2Sign(post({ action: 'get', bucket, path, subjectId }), env.deps)).status,
    ).toBe(404);
    expect(env.service.storage.from).not.toHaveBeenCalled();
    expect(env.sign).not.toHaveBeenCalled();
  });
  it('refuses deletion of attached originals and thumbnails', async () => {
    const env = makeDeps({
      caller: companyCaller(true, true),
      service: client({
        from: {
          company_entries: { data: { group_id: 'group-1' }, error: null },
          company_entry_attachments: { data: { id: 'attachment' }, error: null },
          storage_objects: { data: { owner_profile_id: 'user-1' }, error: null },
        },
      }),
    });
    for (const key of [path, `${path}.thumb.jpg`]) {
      expect(
        (await handleR2Sign(post({ action: 'delete', bucket, path: key, subjectId }), env.deps))
          .status,
      ).toBe(409);
    }
    expect(env.r2fetch).not.toHaveBeenCalled();
  });
  it('presigns immutable PUTs with 60 second lifetime', async () => {
    const env = makeDeps({
      caller: companyCaller(),
      service: client({
        from: {
          company_entries: { data: { group_id: 'group-1' }, error: null },
        },
      }),
    });
    const response = await handleR2Sign(
      post({
        action: 'put',
        bucket,
        path,
        subjectId,
        contentLength: 100,
        contentType: 'image/jpeg',
      }),
      env.deps,
    );
    expect(response.status).toBe(200);
    expect(env.sign.mock.calls[0][0].url).toContain('X-Amz-Expires=60');
    expect((await response.json()).headers['if-none-match']).toBe('*');
  });
});

describe('cancelRefused', () => {
  it('sends a fixed message and logs the database text', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = cancelRefused('violates "storage_objects_pkey"');
    expect(error).toMatchObject({
      status: 409,
      code: 'CANCEL_REFUSED',
      message: 'That upload could not be cancelled',
    });
    expect(log).toHaveBeenCalledWith(expect.any(String), 'violates "storage_objects_pkey"');
  });
});
