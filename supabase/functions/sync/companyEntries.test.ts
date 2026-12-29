import { describe, expect, it, vi } from 'vitest';

import { SyncSession } from './index.ts';

const OWNER = 'owner-profile-id';
const GROUP_ID = '99999999-8888-7777-6666-555555555555';
const MEMBER_ID = '11111111-2222-3333-4444-555555555555';

function caller() {
  const rpc = vi.fn((name: string) =>
    Promise.resolve({ data: name === 'waves_my_member_id' ? MEMBER_ID : {}, error: null }),
  );
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return builder;
  });
  return { client: { rpc, from } as never, rpc };
}

function service() {
  const insert = vi.fn(() => Promise.resolve({ error: null }));
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = { insert };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return builder;
  });
  return { client: { from } as never };
}

function mutation(kind: string, payload: Record<string, unknown>) {
  return {
    clientMutationId: kind,
    kind,
    groupId: GROUP_ID,
    seq: 1,
    clientCreatedAt: '2026-10-19T04:00:00.000Z',
    payload,
  } as never;
}

const ENTRY = '00000000-0000-4000-8000-0000000000aa';
const data = { amount: '100', occurredOn: '2026-11-04' };
const cases = [
  [
    'company.settings_set',
    { defaultDailyRateMinor: '0', approvalsEnabled: true },
    'waves_company_settings_set',
    { p_group_id: GROUP_ID, p_default_daily_rate_minor: '0', p_approvals_enabled: true },
  ],
  [
    'company.settings_set',
    { defaultDailyRateMinor: null, approvalsEnabled: false },
    'waves_company_settings_set',
    { p_group_id: GROUP_ID, p_default_daily_rate_minor: null, p_approvals_enabled: false },
  ],
  [
    'company_entry.create',
    { entryId: ENTRY, memberId: MEMBER_ID, entryKind: 'expense', data },
    'waves_company_entry_create',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_member_id: MEMBER_ID,
      p_entry_kind: 'expense',
      p_data: data,
    },
  ],
  [
    'company_entry.create',
    {
      entryId: ENTRY,
      memberId: null,
      entryKind: 'expense',
      data: { ...data, paidByCompany: true },
    },
    'waves_company_entry_create',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_member_id: null,
      p_entry_kind: 'expense',
      p_data: { ...data, paidByCompany: true },
    },
  ],
  [
    'company_entry.update',
    { entryId: ENTRY, patch: { note: 'Taxi' } },
    'waves_company_entry_update',
    { p_entry_id: ENTRY, p_patch: { note: 'Taxi' } },
  ],
  [
    'company_entry.void',
    { entryId: ENTRY, reason: 'Correction' },
    'waves_company_entry_void',
    { p_entry_id: ENTRY, p_reason: 'Correction' },
  ],
  [
    'company_entry.transition',
    { entryId: ENTRY, to: 'approved', note: 'Checked', expectedVersion: 3 },
    'waves_company_entry_transition',
    { p_entry_id: ENTRY, p_to: 'approved', p_note: 'Checked', p_expected_version: 3 },
  ],
  [
    'company_member.rate_set',
    { memberId: MEMBER_ID, dailyRateMinor: '40000' },
    'waves_company_member_rate_set',
    { p_group_id: GROUP_ID, p_member_id: MEMBER_ID, p_daily_rate_minor: '40000' },
  ],
  [
    'company_member.rate_set',
    { memberId: MEMBER_ID, dailyRateMinor: null },
    'waves_company_member_rate_set',
    { p_group_id: GROUP_ID, p_member_id: MEMBER_ID, p_daily_rate_minor: null },
  ],
  [
    'company_member.rate_set',
    {
      memberId: MEMBER_ID,
      dailyRateMinor: '40000',
      payType: 'hourly',
      payAmountMinor: '5000',
      hourlyRateMinor: '5000',
      otRateMinor: '7500',
    },
    'waves_company_member_rate_set',
    {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER_ID,
      p_daily_rate_minor: '40000',
      p_pay_type: 'hourly',
      p_pay_amount_minor: '5000',
      p_hourly_rate_minor: '5000',
      p_ot_rate_minor: '7500',
    },
  ],
  [
    'company_attendance.set',
    {
      memberId: MEMBER_ID,
      day: '2026-10-30',
      status: 'present',
      note: null,
      hours: '8',
      otHours: '2.5',
    },
    'waves_company_attendance_set',
    {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER_ID,
      p_day: '2026-10-30',
      p_status: 'present',
      p_note: null,
      p_hours: '8',
      p_ot_hours: '2.5',
    },
  ],
  [
    'company_member.employee_id_set',
    { memberId: MEMBER_ID, employeeId: 'EMP-014' },
    'waves_company_employee_id_set',
    { p_group_id: GROUP_ID, p_member_id: MEMBER_ID, p_employee_id: 'EMP-014' },
  ],
  [
    'company_member.department_set',
    { memberId: MEMBER_ID, departmentId: '33333333-3333-4333-8333-333333333333' },
    'waves_company_department_set',
    {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER_ID,
      p_department_id: '33333333-3333-4333-8333-333333333333',
    },
  ],
  [
    'company_departments.set',
    { departments: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Sales' }] },
    'waves_company_departments_set',
    {
      p_group_id: GROUP_ID,
      p_departments: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Sales' }],
    },
  ],
  [
    'company_attendance.set',
    { memberId: MEMBER_ID, day: '2026-10-30', status: 'half', note: null },
    'waves_company_attendance_set',
    {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER_ID,
      p_day: '2026-10-30',
      p_status: 'half',
      p_note: null,
    },
  ],
  [
    'company_leave.decide',
    { id: MEMBER_ID, approve: false, note: 'Busy week' },
    'waves_company_leave_decide',
    { p_group_id: GROUP_ID, p_id: MEMBER_ID, p_approve: false, p_note: 'Busy week' },
  ],
  [
    'company_dates.set',
    { memberId: MEMBER_ID, birthDay: 29, birthMonth: 2, joinedOn: null, showBirthday: true },
    'waves_company_dates_set',
    {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER_ID,
      p_birth_day: 29,
      p_birth_month: 2,
      p_joined_on: null,
      p_show: true,
    },
  ],
  [
    'company_work.remove',
    { taskId: MEMBER_ID },
    'waves_company_work_remove',
    { p_group_id: GROUP_ID, p_task_id: MEMBER_ID },
  ],
  [
    'company_pool.post',
    {
      entryId: ENTRY,
      managerId: MEMBER_ID,
      kind: 'pool_adjustment',
      amountMinor: '-25',
      projectId: null,
      occurredOn: '2026-11-04',
      reason: 'Counted cash',
    },
    'waves_company_pool_post',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_manager_id: MEMBER_ID,
      p_kind: 'pool_adjustment',
      p_amount_minor: '-25',
      p_project_id: null,
      p_occurred_on: '2026-11-04',
      p_reason: 'Counted cash',
    },
  ],
  [
    'company_doc.save',
    {
      docId: ENTRY,
      data: {
        docType: 'bill',
        customerName: ' Ravi ',
        docDate: '2026-11-14',
        items: [{ description: 'Paint', qtyMilli: '2500', rateMinor: '333' }],
        tax: { label: ' GST ', bp: 1800 },
      },
    },
    'waves_company_doc_save',
    {
      p_group_id: GROUP_ID,
      p_doc_id: ENTRY,
      p_data: {
        docType: 'bill',
        customerName: 'Ravi',
        customerPhone: null,
        docDate: '2026-11-14',
        discountMinor: '0',
        notes: null,
        items: [{ description: 'Paint', qtyMilli: '2500', rateMinor: '333' }],
        tax: { label: 'GST', bp: 1800 },
      },
    },
  ],
  [
    'company_doc.payment',
    { docId: ENTRY, paymentId: ENTRY, amountMinor: '500', paidOn: '2026-11-15' },
    'waves_company_doc_payment',
    { p_doc_id: ENTRY, p_payment_id: ENTRY, p_amount: '500', p_paid_on: '2026-11-15' },
  ],
  [
    'company_doc.convert',
    { docId: ENTRY, billId: ENTRY },
    'waves_company_doc_convert',
    { p_doc_id: ENTRY, p_bill_id: ENTRY },
  ],
  [
    'company_member.assign',
    { memberId: MEMBER_ID, managerId: null, reason: '' },
    'waves_company_member_assign',
    { p_member_id: MEMBER_ID, p_manager_id: null, p_reason: null },
  ],
  [
    'company_wage.pay',
    {
      runId: ENTRY,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-07',
      paidOn: '2026-11-07',
      lines: [
        {
          paymentEntryId: ENTRY.replace('aa', 'bb'),
          memberId: MEMBER_ID,
          projectId: null,
          fundingManagerId: null,
          calcMode: 'fixed_weekly',
          days: null,
          rateMinor: null,
          fixedMinor: '600',
          claimIds: [],
          expectedGrossMinor: '600',
          expectedRecoveryMinor: '100',
          expectedNetMinor: '500',
          note: null,
        },
      ],
    },
    'waves_company_wage_pay',
    {
      p_group_id: GROUP_ID,
      p_run_id: ENTRY,
      p_period_start: '2026-11-01',
      p_period_end: '2026-11-07',
      p_paid_on: '2026-11-07',
      p_lines: [
        {
          paymentEntryId: ENTRY.replace('aa', 'bb'),
          memberId: MEMBER_ID,
          projectId: null,
          fundingManagerId: null,
          calcMode: 'fixed_weekly',
          days: null,
          rateMinor: null,
          fixedMinor: '600',
          claimIds: [],
          expectedGrossMinor: '600',
          expectedRecoveryMinor: '100',
          expectedNetMinor: '500',
          note: null,
        },
      ],
    },
  ],
  [
    'company_wage.pay',
    {
      runId: ENTRY,
      periodStart: '2026-11-01',
      periodEnd: '2026-11-07',
      paidOn: '2026-11-07',
      lines: [
        {
          paymentEntryId: ENTRY.replace('aa', 'bb'),
          memberId: MEMBER_ID,
          projectId: null,
          fundingManagerId: null,
          calcMode: 'qty_rate',
          days: null,
          rateMinor: '200',
          fixedMinor: null,
          claimIds: [],
          expectedGrossMinor: '240500',
          expectedRecoveryMinor: '0',
          expectedNetMinor: '240000',
          note: null,
          qty: '1202.5',
          unitLabel: 'bricks',
          otHours: '1',
          otRateMinor: '100',
          recoveryMinor: '0',
          deductions: [{ label: 'Tool', amountMinor: '500' }],
          roundingMinor: '-1',
          paidMinor: '200000',
          dueMinor: '0',
        },
      ],
    },
    'waves_company_wage_pay',
    {
      p_group_id: GROUP_ID,
      p_run_id: ENTRY,
      p_period_start: '2026-11-01',
      p_period_end: '2026-11-07',
      p_paid_on: '2026-11-07',
      p_lines: [
        {
          paymentEntryId: ENTRY.replace('aa', 'bb'),
          memberId: MEMBER_ID,
          projectId: null,
          fundingManagerId: null,
          calcMode: 'qty_rate',
          days: null,
          rateMinor: '200',
          fixedMinor: null,
          claimIds: [],
          expectedGrossMinor: '240500',
          expectedRecoveryMinor: '0',
          expectedNetMinor: '240000',
          note: null,
          qty: '1202.5',
          unitLabel: 'bricks',
          otHours: '1',
          otRateMinor: '100',
          recoveryMinor: '0',
          deductions: [{ label: 'Tool', amountMinor: '500' }],
          roundingMinor: '-1',
          paidMinor: '200000',
          dueMinor: '0',
        },
      ],
    },
  ],
  [
    'company_wage.due_pay',
    { entryId: ENTRY, memberId: MEMBER_ID, amountMinor: '600', paidOn: '2026-11-07', note: null },
    'waves_company_wage_due_pay',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_member_id: MEMBER_ID,
      p_amount: '600',
      p_paid_on: '2026-11-07',
      p_note: null,
    },
  ],
  [
    'company_vendor_entry.create',
    {
      entryId: ENTRY,
      vendorId: MEMBER_ID,
      kind: 'bill',
      amountMinor: '1200',
      occurredOn: '2026-11-10',
      note: null,
    },
    'waves_company_vendor_entry_create',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_vendor_id: MEMBER_ID,
      p_kind: 'bill',
      p_data: { amount: '1200', occurredOn: '2026-11-10', note: null },
    },
  ],
  [
    'company_vendor.set',
    {
      vendorId: MEMBER_ID,
      name: 'Ravi',
      phone: null,
      category: 'Cement',
      categories: [' Cement ', 'Labour'],
    },
    'waves_company_vendor_set',
    {
      p_group_id: GROUP_ID,
      p_vendor_id: MEMBER_ID,
      p_data: { name: 'Ravi', phone: null, category: 'Cement', categories: ['Cement', 'Labour'] },
    },
  ],
  [
    'company_vendor.set',
    { vendorId: MEMBER_ID, name: 'Ravi', phone: null, category: 'Cement' },
    'waves_company_vendor_set',
    {
      p_group_id: GROUP_ID,
      p_vendor_id: MEMBER_ID,
      p_data: { name: 'Ravi', phone: null, category: 'Cement' },
    },
  ],
  [
    'company_vendor_entry.received',
    { entryId: ENTRY, received: true },
    'waves_company_vendor_entry_received',
    { p_entry_id: ENTRY, p_received: true },
  ],
  [
    'company_vendor_entry.update',
    {
      entryId: ENTRY,
      amountMinor: '250000',
      occurredOn: '2026-11-10',
      note: null,
      invoiceNo: 'INV-7',
      expectedVersion: 2,
    },
    'waves_company_vendor_entry_update',
    {
      p_entry_id: ENTRY,
      p_data: {
        amount: '250000',
        occurredOn: '2026-11-10',
        note: null,
        dueOn: null,
        invoiceNo: 'INV-7',
        projectId: null,
      },
      p_version: 2,
    },
  ],
  [
    'company_vendor_entry.dispute',
    { entryId: ENTRY, note: 'cash never came' },
    'waves_company_vendor_entry_dispute',
    { p_entry_id: ENTRY, p_note: 'cash never came' },
  ],
  [
    'company_vendor_entry.reply',
    { entryId: ENTRY, note: 'po attached' },
    'waves_company_vendor_entry_reply',
    { p_entry_id: ENTRY, p_note: 'po attached' },
  ],
  [
    'company_vendor_entry.remind',
    { entryId: ENTRY },
    'waves_company_vendor_entry_remind',
    { p_entry_id: ENTRY },
  ],
] as const;
describe('company sync mutations', () => {
  it.each(cases)('dispatches %s as caller', async (kind, payload, rpc, args) => {
    const scoped = caller();
    const session = new SyncSession(scoped.client, service().client, OWNER);
    expect(await session.apply(mutation(kind, payload))).toMatchObject({ status: 'applied' });
    expect(scoped.rpc).toHaveBeenCalledWith(rpc, args);
  });
  it.each([
    ['company_entry.create', { memberId: MEMBER_ID, entryKind: 'expense', data }],
    [
      'company_entry.create',
      { entryId: ENTRY, memberId: MEMBER_ID, entryKind: 'expense', data: { amount: 100 } },
    ],
    ['company_entry.create', { entryId: ENTRY, memberId: null, entryKind: 'expense', data }],
    [
      'company_entry.create',
      {
        entryId: ENTRY,
        memberId: MEMBER_ID,
        entryKind: 'expense',
        data: { ...data, paidByCompany: true },
      },
    ],
    [
      'company_entry.create',
      {
        entryId: ENTRY,
        memberId: null,
        entryKind: 'expense',
        data: { ...data, paidByCompany: 'yes' },
      },
    ],
    ['company_entry.update', { entryId: ENTRY, patch: [] }],
    ['company_entry.update', { entryId: ENTRY, patch: { status: 'approved' } }],
    ['company_entry.void', { entryId: ENTRY, reason: 5 }],
    ['company_entry.transition', { entryId: ENTRY }],
    ['company_entry.transition', { entryId: ENTRY, to: 'approved' }],
    ['company_entry.transition', { entryId: ENTRY, to: 'approved', expectedVersion: '2' }],
    ['company.settings_set', { defaultDailyRateMinor: '100' }],
    ['company.settings_set', { defaultDailyRateMinor: 100, approvalsEnabled: true }],
    ['company_member.rate_set', { memberId: MEMBER_ID, dailyRateMinor: 40000 }],
    [
      'company_vendor_entry.create',
      {
        entryId: ENTRY,
        vendorId: MEMBER_ID,
        kind: 'bill',
        amountMinor: '-5',
        occurredOn: '2026-11-10',
      },
    ],
    ['company_vendor_entry.received', { entryId: ENTRY, received: 'yes' }],
    ['company_vendor_entry.dispute', { entryId: ENTRY, note: '  ' }],
    ['company_vendor_entry.reply', { entryId: ENTRY }],
    ['company_vendor_entry.remind', { entryId: 'nope' }],
    [
      'company_vendor_entry.update',
      { entryId: ENTRY, amountMinor: '-1', occurredOn: '2026-11-10', expectedVersion: 1 },
    ],
    [
      'company_vendor_entry.update',
      { entryId: ENTRY, amountMinor: '5', occurredOn: '2026-11-10', expectedVersion: 'x' },
    ],
    ['company_vendor.set', { vendorId: MEMBER_ID, name: '  ' }],
    ['company_vendor.set', { vendorId: MEMBER_ID, name: 'R', categories: 'Cement' }],
    ['company_vendor.set', { vendorId: MEMBER_ID, name: 'R', categories: ['A', ''] }],
    ['company_vendor.set', { vendorId: MEMBER_ID, name: 'R', categories: ['x'.repeat(41)] }],
    ['company_vendor.set', { vendorId: MEMBER_ID, name: 'R', categories: [5] }],
    [
      'company_vendor.set',
      { vendorId: MEMBER_ID, name: 'R', categories: Array.from({ length: 11 }, (_, i) => `c${i}`) },
    ],
  ])('rejects malformed %s before RPC', async (kind, payload) => {
    const scoped = caller();
    const session = new SyncSession(scoped.client, service().client, OWNER);
    expect(
      await session.apply(mutation(kind as string, payload as Record<string, unknown>)),
    ).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
    expect(scoped.rpc).not.toHaveBeenCalled();
  });
});

describe("the person's calendar day on a converted estimate", () => {
  const convert = async (app: 'public' | 'business', localDay?: unknown) => {
    const scoped = caller();
    const session = new SyncSession(scoped.client, service().client, OWNER, undefined, app);
    const outcome = await session.apply(
      mutation('company_doc.convert', {
        docId: ENTRY,
        billId: ENTRY,
        ...(localDay !== undefined && { localDay }),
      }),
    );
    return { outcome, rpc: scoped.rpc };
  };
  const plain = { p_doc_id: ENTRY, p_bill_id: ENTRY };

  it('goes to the business function only', async () => {
    expect((await convert('business', '2026-12-29')).rpc).toHaveBeenCalledWith(
      'waves_company_doc_convert',
      { ...plain, p_local_day: '2026-12-29' },
    );
    expect((await convert('public', '2026-12-29')).rpc).toHaveBeenCalledWith(
      'waves_company_doc_convert',
      plain,
    );
  });
  it('is not invented for an older app', async () => {
    expect((await convert('business')).rpc).toHaveBeenCalledWith(
      'waves_company_doc_convert',
      plain,
    );
  });
  it.each(['2026-02-30', '29/12/2026', 20261229, '2026-12-29T04:01:00+05:30'])(
    'refuses %s',
    async (day) => {
      const { outcome, rpc } = await convert('business', day);
      expect(outcome).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
      expect(rpc).not.toHaveBeenCalled();
    },
  );
});

it.each([
  ['INVALID_PHONE: use digits, spaces, + ( ) - and an extension', 'INVALID_PHONE'],
  ['INVALID_DATE: check the date on this device', 'INVALID_DATE'],
])('answers %s with its code', async (message, code) => {
  const scoped = caller();
  scoped.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message } } as never);
  const session = new SyncSession(scoped.client, service().client, OWNER, undefined, 'business');
  expect(
    await session.apply(mutation('company_doc.convert', { docId: ENTRY, billId: ENTRY })),
  ).toMatchObject({ status: 'rejected', code });
});

it('returns stale reviews as deterministic conflicts', async () => {
  const scoped = caller();
  scoped.rpc.mockResolvedValueOnce({
    data: null,
    error: { code: '23514', message: 'VERSION_CONFLICT: entry changed; refresh before review' },
  } as never);
  const session = new SyncSession(scoped.client, service().client, OWNER);
  expect(
    await session.apply(
      mutation('company_entry.transition', { entryId: ENTRY, to: 'approved', expectedVersion: 1 }),
    ),
  ).toMatchObject({ status: 'rejected', code: 'VERSION_CONFLICT' });
});

const policies = {
  version: 1,
  rules: [
    {
      id: 'fuel-month',
      type: 'period_limit',
      target: 'fuel',
      period: 'month',
      limitMinor: '50000',
      effect: 'block',
    },
    { id: 'receipt', type: 'receipt_above', limitMinor: '10000', effect: 'warn' },
  ],
};
const reimbursement = {
  reimbursementId: ENTRY,
  memberId: MEMBER_ID,
  claims: [{ entryId: GROUP_ID, expectedVersion: 2 }],
  adjustments: [],
  cutoff: '2026-11-30',
  paidOn: '2026-12-01',
  expectedAmountMinor: '100',
  note: null,
};

it.each([
  [
    'company.policies_set',
    { policies, expectedRevision: 0 },
    'waves_company_policies_set',
    { p_group_id: GROUP_ID, p_policies: policies, p_expected_revision: 0 },
  ],
  [
    'company.mileage_rate_set',
    { memberId: null, rateMinor: '0' },
    'waves_company_mileage_rate_set',
    { p_group_id: GROUP_ID, p_member_id: null, p_rate_minor: '0' },
  ],
  [
    'company.mileage_rate_set',
    { memberId: MEMBER_ID, rateMinor: null },
    'waves_company_mileage_rate_set',
    { p_group_id: GROUP_ID, p_member_id: MEMBER_ID, p_rate_minor: null },
  ],
  [
    'company.distance_unit_set',
    { unit: 'mi' },
    'waves_company_distance_unit_set',
    { p_group_id: GROUP_ID, p_unit: 'mi' },
  ],
  [
    'company.reimburse',
    reimbursement,
    'waves_company_reimburse',
    {
      p_group_id: GROUP_ID,
      p_reimbursement_id: ENTRY,
      p_member_id: MEMBER_ID,
      p_claims: reimbursement.claims,
      p_adjustments: [],
      p_cutoff: reimbursement.cutoff,
      p_paid_on: reimbursement.paidOn,
      p_expected_amount_minor: '100',
      p_note: null,
    },
  ],
  [
    'company_entry.update',
    {
      entryId: ENTRY,
      patch: {
        vendor: 'Shop',
        gstin: '27AAPFU0939F1ZV',
        invoiceNo: 'INV-1',
        gstRateBps: 1800,
        gstAmountMinor: '15',
        distanceKm: null,
        fromText: null,
        toText: null,
      },
    },
    'waves_company_entry_update',
    {
      p_entry_id: ENTRY,
      p_patch: {
        vendor: 'Shop',
        gstin: '27AAPFU0939F1ZV',
        invoiceNo: 'INV-1',
        gstRateBps: 1800,
        gstAmountMinor: '15',
        distanceKm: null,
        fromText: null,
        toText: null,
      },
    },
  ],
  [
    'company_entry.create',
    {
      entryId: ENTRY,
      memberId: MEMBER_ID,
      entryKind: 'expense',
      data: {
        ...data,
        calcMode: 'distance_rate',
        category: 'fuel',
        distanceKm: '1.25',
        rateMinor: '3',
        fromText: 'A',
        toText: 'B',
      },
    },
    'waves_company_entry_create',
    {
      p_group_id: GROUP_ID,
      p_entry_id: ENTRY,
      p_member_id: MEMBER_ID,
      p_entry_kind: 'expense',
      p_data: {
        ...data,
        calcMode: 'distance_rate',
        category: 'fuel',
        distanceKm: '1.25',
        rateMinor: '3',
        fromText: 'A',
        toText: 'B',
      },
    },
  ],
])('dispatches Phase 3 %s as caller', async (kind, payload, rpc, args) => {
  const scoped = caller();
  const session = new SyncSession(scoped.client, service().client, OWNER);
  expect(
    await session.apply(mutation(kind as string, payload as Record<string, unknown>)),
  ).toMatchObject({ status: 'applied' });
  expect(scoped.rpc).toHaveBeenCalledWith(rpc, args);
});

it.each([
  ['company.policies_set', { policies, expectedRevision: -1 }],
  [
    'company.policies_set',
    {
      policies: {
        version: 1,
        rules: [{ id: 'r', type: 'receipt_above', effect: 'block', limitMinor: '1' }],
      },
      expectedRevision: 0,
    },
  ],
  [
    'company.policies_set',
    {
      policies: {
        version: 1,
        rules: [
          {
            id: 'r',
            type: 'period_limit',
            effect: 'block',
            limitMinor: 1,
            target: 'fuel',
            period: 'year',
          },
        ],
      },
      expectedRevision: 0,
    },
  ],
  ['company.mileage_rate_set', { memberId: MEMBER_ID, rateMinor: 10 }],
  ['company.mileage_rate_set', { memberId: MEMBER_ID, rateMinor: '-1' }],
  ['company.mileage_rate_set', { memberId: 'foreign', rateMinor: '1' }],
  ['company.distance_unit_set', { unit: 'yd' }],
  ['company.reimburse', { ...reimbursement, expectedAmountMinor: 100 }],
  ['company.reimburse', { ...reimbursement, claims: [] }],
  [
    'company.reimburse',
    { ...reimbursement, claims: [{ entryId: GROUP_ID, expectedVersion: '2' }] },
  ],
  ['company.reimburse', { ...reimbursement, adjustments: null }],
  ['company.reimburse', { ...reimbursement, cutoff: '2026-02-30' }],
  ['company_entry.update', { entryId: ENTRY, patch: { gstRateBps: '1800' } }],
  ['company_entry.update', { entryId: ENTRY, patch: { gstAmountMinor: 10 } }],
  ['company_entry.update', { entryId: ENTRY, patch: { distanceKm: '1.001' } }],
  ['company_entry.update', { entryId: ENTRY, patch: { policyFlags: [] } }],
  ['company_entry.update', { entryId: ENTRY, patch: { reimbursementId: ENTRY } }],
])('rejects malformed Phase 3 %s', async (kind, payload) => {
  const scoped = caller();
  const session = new SyncSession(scoped.client, service().client, OWNER);
  expect(
    await session.apply(mutation(kind as string, payload as Record<string, unknown>)),
  ).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
  expect(scoped.rpc).not.toHaveBeenCalled();
});

it.each(['POLICY_BLOCKED', 'ENTRY_REIMBURSED', 'SELECTION_CHANGED', 'IDEMPOTENCY_CONFLICT'])(
  'preserves %s',
  async (code) => {
    const scoped = caller();
    scoped.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '23514', message: `${code}: detail` },
    } as never);
    const session = new SyncSession(scoped.client, service().client, OWNER);
    expect(await session.apply(mutation('company.reimburse', reimbursement))).toMatchObject({
      status: 'rejected',
      code,
    });
  },
);

it.each([
  [
    'company_tag.add',
    { key: 'cement-bags', label: 'Cement', unit: 'bag' },
    'waves_company_tag_add',
    { p_group_id: GROUP_ID, p_key: 'cement-bags', p_label: 'Cement', p_unit: 'bag' },
  ],
  [
    'company_tag.add',
    { key: 'cement', label: 'Cement' },
    'waves_company_tag_add',
    { p_group_id: GROUP_ID, p_key: 'cement', p_label: 'Cement', p_unit: null },
  ],
  [
    'company_tags.set',
    {
      tags: [{ key: 'cement', label: 'Cement', hidden: true, addedBy: MEMBER_ID }],
      industry: 'construction',
    },
    'waves_company_tags_set',
    {
      p_group_id: GROUP_ID,
      p_tags: [{ key: 'cement', label: 'Cement', hidden: true, addedBy: MEMBER_ID }],
      p_industry: 'construction',
    },
  ],
  [
    'company_tags.set',
    { tags: [], industry: null },
    'waves_company_tags_set',
    { p_group_id: GROUP_ID, p_tags: [], p_industry: null },
  ],
  [
    'company.policies_set',
    {
      policies: {
        version: 1,
        rules: [
          {
            id: 'custom',
            type: 'period_limit',
            target: 'cement-bags',
            period: 'month',
            effect: 'block',
            limitMinor: '100',
          },
        ],
      },
      expectedRevision: 0,
    },
    'waves_company_policies_set',
    {
      p_group_id: GROUP_ID,
      p_policies: {
        version: 1,
        rules: [
          {
            id: 'custom',
            type: 'period_limit',
            target: 'cement-bags',
            period: 'month',
            effect: 'block',
            limitMinor: '100',
          },
        ],
      },
      p_expected_revision: 0,
    },
  ],
])('dispatches tag contract %s as caller', async (kind, payload, rpc, args) => {
  const scoped = caller();
  const session = new SyncSession(scoped.client, service().client, OWNER);
  expect(
    await session.apply(mutation(kind as string, payload as Record<string, unknown>)),
  ).toMatchObject({ status: 'applied' });
  expect(scoped.rpc).toHaveBeenCalledWith(rpc, args);
});

it.each([
  ['company_doc.status', { docId: ENTRY, status: 'paid' }],
  [
    'company_doc.payment',
    { docId: ENTRY, paymentId: ENTRY, amountMinor: '-5', paidOn: '2026-11-15' },
  ],
  ['company_doc.save', { docId: ENTRY, data: { docType: 'invoice', items: [] } }],
  ['company_tag.add', { key: 'BAD', label: 'Cement' }],
  ['company_tag.add', { key: 'cement', label: '' }],
  ['company_tag.add', { key: 'cement', label: 'x'.repeat(41) }],
  ['company_tag.add', { key: 'cement', label: 'Cement', hidden: true }],
  ['company_tag.add', { key: 'cement', label: 'Cement', unit: null }],
  ['company_tags.set', { tags: [], industry: 'agriculture' }],
  ['company_tags.set', { tags: [] }],
  [
    'company_tags.set',
    {
      tags: [
        { key: 'a', label: 'A' },
        { key: 'a', label: 'B' },
      ],
      industry: null,
    },
  ],
  ['company_tags.set', { tags: [{ key: 'a', label: 'A', hidden: 'yes' }], industry: null }],
  ['company_tags.set', { tags: [{ key: 'a', label: 'A', addedBy: 'invalid' }], industry: null }],
  [
    'company_tags.set',
    { tags: Array.from({ length: 51 }, (_, i) => ({ key: `a${i}`, label: 'A' })), industry: null },
  ],
])('rejects invalid tag contract %s before RPC', async (kind, payload) => {
  const scoped = caller();
  const session = new SyncSession(scoped.client, service().client, OWNER);
  expect(
    await session.apply(mutation(kind as string, payload as Record<string, unknown>)),
  ).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
  expect(scoped.rpc).not.toHaveBeenCalled();
});

describe('company task priority', () => {
  const task = {
    taskId: ENTRY,
    memberId: MEMBER_ID,
    day: '2026-11-04',
    title: 'Fix the gate',
    projectId: null,
    status: 'todo',
    blockedReason: null,
    note: null,
    dueTime: null,
  };
  it('sets the priority after the task write; an older client sends none', async () => {
    const scoped = caller();
    const session = new SyncSession(scoped.client, service().client, OWNER);
    await session.apply(mutation('company_work.set', { ...task, priority: 'very_urgent' }));
    expect(scoped.rpc.mock.calls.map((c) => c[0])).toEqual([
      'waves_company_work_set',
      'waves_company_work_priority_set',
    ]);
    expect(scoped.rpc).toHaveBeenLastCalledWith('waves_company_work_priority_set', {
      p_group_id: GROUP_ID,
      p_task_id: ENTRY,
      p_priority: 'very_urgent',
    });
    const old = caller();
    await new SyncSession(old.client, service().client, OWNER).apply(
      mutation('company_work.set', task),
    );
    expect(old.rpc.mock.calls.map((c) => c[0])).toEqual(['waves_company_work_set']);
  });
  it('rejects an unknown priority before any call', async () => {
    const scoped = caller();
    const session = new SyncSession(scoped.client, service().client, OWNER);
    expect(
      await session.apply(mutation('company_work.set', { ...task, priority: 'loud' })),
    ).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
    expect(scoped.rpc).not.toHaveBeenCalled();
  });
});

describe('company task helpers', () => {
  const task = {
    taskId: ENTRY,
    memberId: MEMBER_ID,
    day: '2026-11-04',
    title: 'Fix the gate',
    projectId: null,
    status: 'todo',
    blockedReason: null,
    note: null,
    dueTime: null,
  };
  const ids = (n: number) =>
    Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-00000000000${i + 1}`);
  it('sets the helpers after the task write; an older client sends none', async () => {
    const scoped = caller();
    await new SyncSession(scoped.client, service().client, OWNER).apply(
      mutation('company_work.set', { ...task, helperIds: ids(2) }),
    );
    expect(scoped.rpc.mock.calls.map((c) => c[0])).toEqual([
      'waves_company_work_set',
      'waves_company_work_helpers_set',
    ]);
    expect(scoped.rpc).toHaveBeenLastCalledWith('waves_company_work_helpers_set', {
      p_group_id: GROUP_ID,
      p_task_id: ENTRY,
      p_helper_ids: ids(2),
    });
    const old = caller();
    await new SyncSession(old.client, service().client, OWNER).apply(
      mutation('company_work.set', task),
    );
    expect(old.rpc.mock.calls.map((c) => c[0])).toEqual(['waves_company_work_set']);
  });
  it.each([
    ['more than five', ids(6)],
    ['duplicates', [ids(1)[0], ids(1)[0]]],
    ['not uuids', ['nope']],
    ['not a list', 'x'],
  ])('rejects %s before any call', async (_name, helperIds) => {
    const scoped = caller();
    expect(
      await new SyncSession(scoped.client, service().client, OWNER).apply(
        mutation('company_work.set', { ...task, helperIds }),
      ),
    ).toMatchObject({ status: 'rejected', code: 'VALIDATION_FAILED' });
    expect(scoped.rpc).not.toHaveBeenCalled();
  });
});
