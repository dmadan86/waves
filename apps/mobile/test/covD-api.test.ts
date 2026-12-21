import { beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({
  rpc: vi.fn(),
  functions: { invoke: vi.fn() },
  from: vi.fn(),
  auth: {
    refreshSession: vi.fn(async () => ({})),
    updateUser: vi.fn(),
    verifyOtp: vi.fn(),
  },
}));
const authedRpc = vi.hoisted(() => vi.fn());
const storage = vi.hoisted(() => ({ putImage: vi.fn(async () => undefined) }));
const phoneAuth = vi.hoisted(() => ({
  attachPhoneCode: vi.fn(async () => undefined),
  sendPhoneCode: vi.fn(async () => undefined),
}));
const referral = vi.hoisted(() => ({
  parseClaimOutcome: vi.fn((d: unknown) => ({ parsed: d })),
  parseMyReferral: vi.fn((d: unknown) => ({ mine: d })),
}));
const events = vi.hoisted(() => ({ trackFeature: vi.fn() }));

vi.mock('expo-crypto', () => ({ randomUUID: () => 'rid' }));
vi.mock('@/lib/backend', () => ({ backend, authedRpc, authedMyProfile: vi.fn() }));
vi.mock('@/demo/ids', () => ({
  isDemoGroupId: (v: string | null) => v === 'demo-group',
  isDemoId: (v: string) => v === 'demo-expense',
}));
vi.mock('@/lib/storage', () => ({
  imageUrl: vi.fn(),
  putImage: storage.putImage,
  removeImage: vi.fn(),
}));
vi.mock('@/lib/personPrivacy', () => ({ withoutCoMemberEmail: vi.fn() }));
vi.mock('@/lib/events', () => events);
vi.mock('@/lib/referral', () => referral);
vi.mock('@/lib/phone', () => ({ normaliseContactPhone: vi.fn() }));
vi.mock('@/lib/safeBig', () => ({ safeBig: (v: unknown) => BigInt(v as string) }));
vi.mock('@/lib/phoneAuth', () => phoneAuth);
vi.mock('@/lib/fxStale', () => ({
  readFxReply: vi.fn(),
  StaleFxRateError: class extends Error {},
}));
vi.mock('@/lib/device', () => ({ appVersion: vi.fn() }));
vi.mock('@/i18n', () => ({
  activeStrings: () => ({ common: { tooFastLater: 'later', tooFastMoment: 'moment' } }),
  withDialCode: vi.fn(),
}));

const api = await import('../src/data/api');

const ok = (data: unknown) => ({ data, error: null });
const fail = (message: string) => ({ data: null, error: { message } });

beforeEach(() => {
  vi.clearAllMocks();
  backend.rpc.mockResolvedValue(ok(null));
  authedRpc.mockResolvedValue(ok(null));
});

describe('currency readiness and convert', () => {
  it('normalises readiness rows; demo is ready; errors throw', async () => {
    await expect(api.fetchGroupCurrencyReadiness('demo-group')).resolves.toEqual([]);
    backend.rpc.mockResolvedValueOnce(
      ok([{ currency: ' USD ', missing_rates: '2', foreign_settlements: 1 }]),
    );
    await expect(api.fetchGroupCurrencyReadiness('g')).resolves.toEqual([
      { currency: 'USD', missing_rates: 2, foreign_settlements: 1 },
    ]);
    expect(backend.rpc).toHaveBeenCalledWith('waves_group_currency_readiness', { p_group_id: 'g' });
    await expect(api.fetchGroupCurrencyReadiness('g')).resolves.toEqual([]);
    backend.rpc.mockResolvedValueOnce(fail('nope'));
    await expect(api.fetchGroupCurrencyReadiness('g')).rejects.toThrow('nope');
    await api.setGroupConvert('g', true);
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_set_group_convert', {
      p_group_id: 'g',
      p_on: true,
    });
    backend.rpc.mockResolvedValueOnce(fail('NOT_READY'));
    await expect(api.setGroupConvert('g', true)).rejects.toThrow('NOT_READY');
  });
});

describe('verdict-returning RPCs', () => {
  const verdicts: [string, () => Promise<unknown>, string, Record<string, unknown>][] = [
    ['claim', () => api.claimMemberAsMe('m1'), 'waves_claim_member_as_me', { p_member_id: 'm1' }],
    [
      'accept invite',
      () => api.answerGroupInvite('r1', true),
      'waves_accept_group_invite',
      { p_request_id: 'r1' },
    ],
    [
      'decline invite',
      () => api.answerGroupInvite('r1', false),
      'waves_decline_group_invite',
      { p_request_id: 'r1' },
    ],
    [
      'invite by phone',
      () => api.inviteFamilyByPhone('g', '+91'),
      'waves_invite_family_by_phone',
      { p_group_id: 'g', p_phone: '+91' },
    ],
    [
      'answer family',
      () => api.answerFamilyInvite('i1', false),
      'waves_answer_family_invite',
      { p_invite_id: 'i1', p_accept: false },
    ],
    [
      'cancel family',
      () => api.cancelFamilyInvite('i1'),
      'waves_cancel_family_invite',
      { p_invite_id: 'i1' },
    ],
    [
      'cancel link',
      () => api.cancelMemberLink('r1'),
      'waves_cancel_member_link',
      { p_request_id: 'r1' },
    ],
  ];
  it.each(verdicts)(
    '%s: passes the args, defaults to not-ok, throws errors',
    async (_n, call, fn, args) => {
      await expect(call()).resolves.toEqual({ ok: false });
      expect(backend.rpc).toHaveBeenCalledWith(fn, args);
      backend.rpc.mockResolvedValueOnce(ok({ ok: true, status: 'approved' }));
      await expect(call()).resolves.toEqual({ ok: true, status: 'approved' });
      backend.rpc.mockResolvedValueOnce(fail(`${fn} failed`));
      await expect(call()).rejects.toThrow(`${fn} failed`);
    },
  );
});

describe('list reads', () => {
  const lists: [string, (g: string) => Promise<unknown>, string, Record<string, unknown>][] = [
    ['invites', api.fetchGroupInvites, 'waves_group_invites', { p_group_id: 'g' }],
    [
      'family invites',
      api.fetchGroupFamilyInvites,
      'waves_group_family_invites',
      { p_group_id: 'g' },
    ],
    ['links', api.fetchGroupMemberLinks, 'waves_group_member_links', { p_group_id: 'g' }],
    [
      'candidates',
      api.fetchMemberLinkCandidates,
      'waves_member_link_candidates',
      { p_group_id: 'g' },
    ],
  ];
  it.each(lists)(
    '%s: empty for demo, rows or [] otherwise, errors throw',
    async (_n, read, fn, args) => {
      await expect(read('demo-group')).resolves.toEqual([]);
      expect(backend.rpc).not.toHaveBeenCalled();
      await expect(read('g')).resolves.toEqual([]);
      expect(backend.rpc).toHaveBeenCalledWith(fn, args);
      backend.rpc.mockResolvedValueOnce(ok([{ id: 1 }]));
      await expect(read('g')).resolves.toEqual([{ id: 1 }]);
      backend.rpc.mockResolvedValueOnce(fail('x'));
      await expect(read('g')).rejects.toThrow('x');
    },
  );

  it('my invites and links go through the authed RPC', async () => {
    await expect(api.fetchMyFamilyInvites()).resolves.toEqual([]);
    expect(authedRpc).toHaveBeenCalledWith('waves_my_family_invites');
    authedRpc.mockResolvedValueOnce(ok([{ id: 'l' }]));
    await expect(api.fetchMyMemberLinks()).resolves.toEqual([{ id: 'l' }]);
    authedRpc.mockResolvedValueOnce(fail('auth'));
    await expect(api.fetchMyFamilyInvites()).rejects.toThrow('auth');
    authedRpc.mockResolvedValueOnce(fail('auth2'));
    await expect(api.fetchMyMemberLinks()).rejects.toThrow('auth2');
  });

  it('company past people: read and add', async () => {
    await expect(api.fetchCompanyPastPeople('g')).resolves.toEqual([]);
    expect(backend.rpc).toHaveBeenCalledWith('waves_company_past_people', { p_target_group: 'g' });
    backend.rpc.mockResolvedValueOnce(fail('admin only'));
    await expect(api.fetchCompanyPastPeople('g')).rejects.toThrow('admin only');
    await api.addCompanyPastPeople('g', ['m1']);
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_company_add_past_people', {
      p_target_group: 'g',
      p_source_member_ids: ['m1'],
    });
    backend.rpc.mockResolvedValueOnce(fail('no'));
    await expect(api.addCompanyPastPeople('g', [])).rejects.toThrow('no');
  });

  it('join tokens: ensure and reset', async () => {
    backend.rpc.mockResolvedValueOnce(ok('tok-1'));
    await expect(api.ensureGroupJoinToken('g')).resolves.toBe('tok-1');
    backend.rpc.mockResolvedValueOnce(ok('tok-2'));
    await expect(api.resetGroupJoinToken('g')).resolves.toBe('tok-2');
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_reset_group_join_token', {
      p_group_id: 'g',
    });
    backend.rpc.mockResolvedValueOnce(fail('e1'));
    await expect(api.ensureGroupJoinToken('g')).rejects.toThrow('e1');
    backend.rpc.mockResolvedValueOnce(fail('e2'));
    await expect(api.resetGroupJoinToken('g')).rejects.toThrow('e2');
  });

  it('nudge times: a map by member, empty for demo', async () => {
    await expect(api.fetchMyNudgeTimes('demo-group')).resolves.toEqual(new Map());
    backend.rpc.mockResolvedValueOnce(ok([{ to_member_id: 'm2', last_nudged_at: 'T' }]));
    await expect(api.fetchMyNudgeTimes('g')).resolves.toEqual(new Map([['m2', 'T']]));
    await expect(api.fetchMyNudgeTimes('g')).resolves.toEqual(new Map());
    backend.rpc.mockResolvedValueOnce(fail('n'));
    await expect(api.fetchMyNudgeTimes('g')).rejects.toThrow('n');
  });

  it('remove member', async () => {
    await api.removeMember('m1');
    expect(backend.rpc).toHaveBeenCalledWith('waves_remove_member', { p_member_id: 'm1' });
    backend.rpc.mockResolvedValueOnce(fail('admins only'));
    await expect(api.removeMember('m1')).rejects.toThrow('admins only');
  });
});

describe('contacts', () => {
  it('unlinks, refreshing the session', async () => {
    backend.functions.invoke.mockResolvedValueOnce({ data: { unlinked: true }, error: null });
    await api.unlinkContact(api.ContactChannel.Email);
    expect(backend.functions.invoke).toHaveBeenCalledWith('contact-unlink', {
      body: { channel: 'email' },
    });
    expect(backend.auth.refreshSession).toHaveBeenCalled();
  });
  it('throws when the server did not unlink', async () => {
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: null });
    await expect(api.unlinkContact(api.ContactChannel.Phone)).rejects.toThrow('Could not unlink');
  });
  it('turns a coded refusal into ContactUnlinkRefused with its unlock time', async () => {
    const context = new Response(
      JSON.stringify({ code: 'TOO_SOON', unlockAt: '2026-12-25T00:00:00Z' }),
    );
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: { context } });
    const err = (await api
      .unlinkContact(api.ContactChannel.Email)
      .catch((e: unknown) => e)) as InstanceType<typeof api.ContactUnlinkRefused>;
    expect(err).toBeInstanceOf(api.ContactUnlinkRefused);
    expect(err.code).toBe('TOO_SOON');
    expect(err.unlockAt).toBe(Date.parse('2026-12-25T00:00:00Z'));

    backend.functions.invoke.mockResolvedValueOnce({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'LAST_SIGN_IN' })) },
    });
    const last = (await api
      .unlinkContact(api.ContactChannel.Email)
      .catch((e: unknown) => e)) as InstanceType<typeof api.ContactUnlinkRefused>;
    expect(last.unlockAt).toBeNull();
  });
  it('rethrows any other failure as is', async () => {
    const other = { context: new Response('not json'), message: 'boom' };
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: other });
    await expect(api.unlinkContact(api.ContactChannel.Email)).rejects.toBe(other);
    const coded = { context: new Response(JSON.stringify({ code: 'OTHER' })) };
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: coded });
    await expect(api.unlinkContact(api.ContactChannel.Email)).rejects.toBe(coded);
    const plain = { message: 'plain' };
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: plain });
    await expect(api.unlinkContact(api.ContactChannel.Email)).rejects.toBe(plain);
  });
  it('reads unlink times per known channel, and {} on any failure', async () => {
    backend.from.mockReturnValueOnce({
      select: async () =>
        ok([
          { channel: 'email', unlinked_at: 'E' },
          { channel: 'phone', unlinked_at: 'P' },
          { channel: 'fax', unlinked_at: 'F' },
        ]),
    });
    await expect(api.fetchContactUnlinks()).resolves.toEqual({ email: 'E', phone: 'P' });
    backend.from.mockReturnValueOnce({ select: async () => fail('no table') });
    await expect(api.fetchContactUnlinks()).resolves.toEqual({});
    backend.from.mockImplementationOnce(() => {
      throw new Error('offline');
    });
    await expect(api.fetchContactUnlinks()).resolves.toEqual({});
  });
  it('adding a contact: phone through the phone-code path, email through auth with friendly errors', async () => {
    await api.startAddingContact(api.ContactChannel.Phone, '+919876543210');
    expect(phoneAuth.sendPhoneCode).toHaveBeenCalled();
    backend.auth.updateUser.mockResolvedValueOnce({ error: null });
    await api.startAddingContact(api.ContactChannel.Email, ' A@B.co ');
    expect(backend.auth.updateUser).toHaveBeenCalled();
    backend.auth.updateUser.mockResolvedValueOnce({
      error: { message: 'Manual linking is disabled' },
    });
    await expect(api.startAddingContact(api.ContactChannel.Email, 'a@b.co')).rejects.toThrow(
      'switched off',
    );
    backend.auth.updateUser.mockResolvedValueOnce({ error: { message: 'rate' } });
    await expect(api.startAddingContact(api.ContactChannel.Email, 'a@b.co')).rejects.toThrow(
      'rate',
    );
  });
  it('confirming a contact verifies the code on the right path', async () => {
    await api.confirmContact(api.ContactChannel.Phone, '+919876543210', ' 123456 ');
    expect(phoneAuth.attachPhoneCode).toHaveBeenCalledWith(expect.any(String), '123456');
    backend.auth.verifyOtp.mockResolvedValueOnce({ error: null });
    await api.confirmContact(api.ContactChannel.Email, 'a@b.co', '111');
    expect(backend.auth.verifyOtp).toHaveBeenCalledWith(
      expect.objectContaining({ token: '111', type: 'email_change' }),
    );
    backend.auth.verifyOtp.mockResolvedValueOnce({ error: { message: 'expired' } });
    await expect(api.confirmContact(api.ContactChannel.Email, 'a@b.co', '1')).rejects.toThrow(
      'expired',
    );
  });
});

describe('receipt scanning', () => {
  it('uploads the photo then asks the parser for it', async () => {
    backend.functions.invoke.mockResolvedValueOnce({ data: { receiptId: 'rid' }, error: null });
    await expect(
      api.scanReceipt({ groupId: 'g', base64: 'AAA', mimeType: 'image/png', currency: 'USD' }),
    ).resolves.toEqual({ receiptId: 'rid' });
    expect(storage.putImage).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: 'receipts', groupId: 'g', base64: 'AAA' }),
    );
    expect(backend.functions.invoke.mock.calls[0]![1].body).toMatchObject({
      groupId: 'g',
      receiptId: 'rid',
      source: 'camera',
      currency: 'USD',
    });
  });
  it('words a parser refusal: rate-limited in the person’s language, coded otherwise', async () => {
    const limited = (retry: string) => ({
      context: {
        headers: { get: () => retry },
        json: async () => ({ code: 'RATE_LIMITED' }),
      },
    });
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: limited('120') });
    await expect(api.scanReceipt({ groupId: 'g', base64: 'A' })).rejects.toThrow('later');
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: limited('5') });
    await expect(api.scanReceiptNoGroup({ base64: 'A' })).rejects.toThrow('moment');
    backend.functions.invoke.mockResolvedValueOnce({
      data: null,
      error: { context: { json: async () => ({ code: 'NOT_A_MEMBER', message: 'no' }) } },
    });
    await expect(api.scanReceiptNoGroup({ base64: 'A' })).rejects.toThrow('NOT_A_MEMBER: no');
    backend.functions.invoke.mockResolvedValueOnce({ data: null, error: new Error('net') });
    await expect(api.scanReceiptNoGroup({ base64: 'A' })).rejects.toThrow('net');
  });
  it('a no-group scan sends the image inline and counts the feature', async () => {
    backend.functions.invoke.mockResolvedValueOnce({ data: { parsed: {} }, error: null });
    await api.scanReceiptNoGroup({ base64: 'B', mimeType: null });
    expect(backend.functions.invoke.mock.calls[0]![1].body).toMatchObject({
      imageBase64: 'B',
      source: 'camera',
    });
    expect(events.trackFeature).toHaveBeenCalledWith('receipt_scan');
  });
});

describe('referrals, resplit and company employment', () => {
  it('referral reads go through the parsers and throw errors', async () => {
    backend.rpc.mockResolvedValueOnce(ok({ code: 'ABC' }));
    await expect(api.fetchMyReferral()).resolves.toEqual({ mine: { code: 'ABC' } });
    backend.rpc.mockResolvedValueOnce(ok({ ok: true }));
    await expect(api.claimReferral('ABC')).resolves.toEqual({ parsed: { ok: true } });
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_claim_referral', { p_code: 'ABC' });
    backend.rpc.mockResolvedValueOnce(fail('r1'));
    await expect(api.fetchMyReferral()).rejects.toThrow('r1');
    backend.rpc.mockResolvedValueOnce(fail('r2'));
    await expect(api.claimReferral('x')).rejects.toThrow('r2');
  });
  it('resplit and undo unwrap the RPC result', async () => {
    backend.rpc.mockResolvedValueOnce(ok({ batchId: 'b', count: 2 }));
    await expect(api.resplitDeparted('g', 'm', [], 'cm')).resolves.toEqual({
      batchId: 'b',
      count: 2,
    });
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_resplit_departed', {
      p_group_id: 'g',
      p_member_id: 'm',
      p_items: [],
      p_client_mutation_id: 'cm',
    });
    await expect(api.undoResplit('b')).rejects.toThrow('No data returned');
    backend.rpc.mockResolvedValueOnce(fail('locked'));
    await expect(api.undoResplit('b')).rejects.toThrow('locked');
  });
  it('employment writes trim and default their fields', async () => {
    await api.setCompanyEmploymentType('g', { memberId: 'm', employmentType: null });
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_company_employment_type_set', {
      p_group_id: 'g',
      p_member_id: 'm',
      p_type: null,
    });
    await api.setCompanyEmployment('g', {
      memberId: 'm',
      employed: false,
      note: '  left  ',
      newEmployeeId: '  ',
    });
    expect(backend.rpc).toHaveBeenLastCalledWith('waves_company_employment_set', {
      p_group_id: 'g',
      p_member_id: 'm',
      p_employed: false,
      p_ended_on: null,
      p_note: 'left',
      p_clear_employee_id: false,
      p_new_employee_id: null,
      p_reason: null,
    });
    backend.rpc.mockResolvedValueOnce(fail('t'));
    await expect(
      api.setCompanyEmploymentType('g', { memberId: 'm', employmentType: 'x' }),
    ).rejects.toThrow('t');
    backend.rpc.mockResolvedValueOnce(fail('e'));
    await expect(api.setCompanyEmployment('g', { memberId: 'm', employed: true })).rejects.toThrow(
      'e',
    );
  });
});
