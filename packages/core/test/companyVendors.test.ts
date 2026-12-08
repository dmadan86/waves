import { describe, expect, it } from 'vitest';
import {
  canRemindVendorBill,
  vendorRemindState,
  vendorNameTaken,
  canReviewVendorBill,
  vendorLineByBusiness,
  duplicateVendorBill,
  emptyMirror,
  materialiseVendors,
  openVendorBills,
  pendingVendorBills,
  poolBalance,
  reconcile,
  sortVendorLines,
  SyncTable,
  vendorBalance,
  vendorDueBeforeBillDate,
  type QueuedMutation,
  type SyncChange,
  type VendorLine,
  vendorRejectReason,
} from '../src';

let seq = 0;
const row = (table: SyncTable, r: Record<string, unknown>): SyncChange => ({
  table,
  groupId: 'g',
  seq: ++seq,
  row: { group_id: 'g', deleted_at: null, ...r },
});
const mirrorWith = (changes: SyncChange[]) => reconcile(emptyMirror(), changes).state;
const queued = (kind: string, payload: Record<string, unknown>, n: number): QueuedMutation =>
  ({
    clientMutationId: `m${n}`,
    kind,
    groupId: 'g',
    clientCreatedAt: '2026-11-11T00:00:00Z',
    payload,
    seq: n,
    attempts: 0,
    nextAttemptAt: 0,
  }) as unknown as QueuedMutation;
const line = (over: Partial<VendorLine>): VendorLine => ({
  id: String(++seq),
  vendorId: 'v',
  kind: 'bill',
  amount: 100n,
  occurredOn: '2026-11-10',
  note: null,
  status: 'approved',
  createdBy: 'm',
  fundingManagerId: null,
  receivedAt: null,
  reviewNote: null,
  version: 1,
  createdAt: '',
  deleted: false,
  ...over,
});

describe('vendor balance', () => {
  it('bills add, advances and payments subtract, in plain bigint', () => {
    expect(vendorBalance([])).toBe(0n);
    expect(
      vendorBalance([
        line({ amount: 1500000n }),
        line({ kind: 'payment', amount: 300000n }),
        line({ kind: 'advance', amount: 100000n }),
      ]),
    ).toBe(1100000n);
  });
  it('overpaying leaves the vendor holding an advance (negative)', () => {
    expect(vendorBalance([line({ amount: 100n }), line({ kind: 'advance', amount: 400n })])).toBe(
      -300n,
    );
  });
  it('pending, rejected and deleted lines never count; receipt does not change the balance', () => {
    const lines = [
      line({ amount: 100n }),
      line({ amount: 900n, status: 'pending' }),
      line({ amount: 700n, status: 'rejected' }),
      line({ amount: 500n, deleted: true }),
      line({ kind: 'payment', amount: 40n, receivedAt: '2026-11-11' }),
    ];
    expect(vendorBalance(lines)).toBe(60n);
    expect(pendingVendorBills(lines).map((l) => l.amount)).toEqual([900n]);
  });
  it('lists newest first', () => {
    const a = line({ occurredOn: '2026-11-01' });
    const b = line({ occurredOn: '2026-11-09' });
    expect(sortVendorLines([a, b])).toEqual([b, a]);
  });
});

describe('manager pool and vendors', () => {
  it('only confirmed payments the manager recorded come out of their pool', () => {
    const lines = [
      line({ kind: 'payment', amount: 400n, fundingManagerId: 'mgr' }),
      line({ kind: 'advance', amount: 100n, fundingManagerId: 'mgr' }),
      line({ kind: 'payment', amount: 50n, fundingManagerId: 'other' }),
      line({ kind: 'bill', amount: 999n }),
      line({ kind: 'payment', amount: 7n, fundingManagerId: 'mgr', deleted: true }),
    ];
    const p = poolBalance([], 'mgr', lines);
    expect(p.vendorPaid).toBe(500n);
    expect(p.balance).toBe(-500n);
    expect(poolBalance([], 'mgr').vendorPaid).toBe(0n);
  });
});

describe('materialiseVendors', () => {
  const state = mirrorWith([
    row(SyncTable.CompanyVendors, {
      id: 'v',
      name: 'Ravi Traders',
      added_by: 'o',
      member_id: null,
      version: 1,
    }),
    row(SyncTable.CompanyVendorEntries, {
      id: 'e1',
      vendor_id: 'v',
      kind: 'bill',
      amount: '1200',
      occurred_on: '2026-11-10',
      status: 'approved',
      created_by: 'o',
      version: 1,
      created_at: '2026-11-10T00:00:00Z',
    }),
  ]);
  const opts = { groupId: 'g', myMemberId: 'o', isVendor: false };
  it('reads pulled rows', () => {
    const out = materialiseVendors(state, [], opts);
    expect(out.vendors.map((v) => v.name)).toEqual(['Ravi Traders']);
    expect(vendorBalance(out.lines)).toBe(1200n);
  });
  it('a queued payment reads as saved at once and a queued add shows the vendor', () => {
    const q = [
      queued(
        'company_vendor.set',
        { vendorId: 'n', name: 'New Co', phone: null, category: null },
        1,
      ),
      queued(
        'company_vendor_entry.create',
        {
          entryId: 'p',
          vendorId: 'v',
          kind: 'payment',
          amountMinor: '200',
          occurredOn: '2026-11-11',
          note: null,
        },
        2,
      ),
    ];
    const out = materialiseVendors(state, q, opts);
    expect(out.vendors.map((v) => v.name).sort()).toEqual(['New Co', 'Ravi Traders']);
    expect(vendorBalance(out.lines)).toBe(1000n);
  });
  it("a vendor's own queued bill is pending and does not count; a review confirms it", () => {
    const create = queued(
      'company_vendor_entry.create',
      {
        entryId: 'b',
        vendorId: 'v',
        kind: 'bill',
        amountMinor: '50',
        occurredOn: '2026-11-11',
        note: null,
      },
      1,
    );
    const mine = materialiseVendors(state, [create], { ...opts, isVendor: true });
    expect(vendorBalance(mine.lines)).toBe(1200n);
    expect(pendingVendorBills(mine.lines)).toHaveLength(1);
    const review = queued(
      'company_vendor_entry.review',
      { entryId: 'b', to: 'approved', note: null, expectedVersion: 1 },
      2,
    );
    expect(
      vendorBalance(materialiseVendors(state, [create, review], { ...opts, isVendor: true }).lines),
    ).toBe(1250n);
  });
  it('a queued void or remove hides the line or vendor; a rejected mutation changes nothing', () => {
    const voided = queued('company_vendor_entry.void', { entryId: 'e1', reason: null }, 1);
    expect(materialiseVendors(state, [voided], opts).lines).toHaveLength(0);
    const removed = queued('company_vendor.remove', { vendorId: 'v' }, 1);
    expect(materialiseVendors(state, [removed], opts).vendors).toHaveLength(0);
    const refused = {
      ...voided,
      rejection: { code: 'X', message: 'x' },
    } as unknown as QueuedMutation;
    expect(materialiseVendors(state, [refused], opts).lines).toHaveLength(1);
  });
});

describe('vendor bill review', () => {
  it('a pending bill either way; a declined one only back to confirmed, after the reply', () => {
    const pending = line({ status: 'pending' });
    expect(canReviewVendorBill(pending, 'approved')).toBe(true);
    expect(canReviewVendorBill(pending, 'rejected')).toBe(true);
    const declined = line({ status: 'rejected', reviewNote: 'no po' });
    expect(canReviewVendorBill(declined, 'approved')).toBe(false);
    const replied = { ...declined, replyNote: 'po attached' };
    expect(canReviewVendorBill(replied, 'approved')).toBe(true);
    expect(canReviewVendorBill(replied, 'rejected')).toBe(false);
    expect(canReviewVendorBill(line({}), 'rejected')).toBe(false);
    expect(canReviewVendorBill({ ...replied, deleted: true }, 'approved')).toBe(false);
    expect(canReviewVendorBill(line({ kind: 'payment', status: 'pending' }), 'approved')).toBe(
      false,
    );
  });

  it('a decline needs a reason that is more than spaces', () => {
    expect(vendorRejectReason(null)).toBeNull();
    expect(vendorRejectReason('   ')).toBeNull();
    expect(vendorRejectReason(' wrong rate ')).toBe('wrong rate');
  });

  it('a queued confirm after the reply counts the bill and keeps the decline note', () => {
    const state = mirrorWith([
      row(SyncTable.CompanyVendors, { id: 'v', name: 'Ravi', added_by: 'm', version: 1 }),
      row(SyncTable.CompanyVendorEntries, {
        id: 'r',
        vendor_id: 'v',
        kind: 'bill',
        amount: '70',
        occurred_on: '2026-11-10',
        status: 'rejected',
        review_note: 'no po',
        reply_note: 'po attached',
        created_by: 'm',
        version: 2,
      }),
    ]);
    const confirm = queued(
      'company_vendor_entry.review',
      { entryId: 'r', to: 'approved', note: null, expectedVersion: 2 },
      1,
    );
    const out = materialiseVendors(state, [confirm], {
      groupId: 'g',
      myMemberId: 'm',
      isVendor: false,
    });
    expect(out.lines[0]).toMatchObject({ status: 'approved', reviewNote: 'no po' });
    expect(vendorBalance(out.lines)).toBe(70n);
  });
});

describe('vendor bill details, dispute, reply and remind', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();

  it('payments and advances cover the oldest bills first', () => {
    const a = line({ id: 'a', amount: 1000n, occurredOn: '2026-11-01' });
    const b = line({ id: 'b', amount: 1000n, occurredOn: '2026-11-05' });
    const c = line({ id: 'c', amount: 500n, occurredOn: '2026-11-09' });
    const pay = line({ id: 'p', kind: 'payment', amount: 1500n });
    expect(openVendorBills([a, b, c, pay]).map((l) => l.id)).toEqual(['b', 'c']);
    expect(openVendorBills([a, b, c]).map((l) => l.id)).toEqual(['a', 'b', 'c']);
    // A pending or voided line never counts either way.
    const voided = line({ id: 'x', kind: 'payment', amount: 9999n, deleted: true });
    const pending = line({ id: 'y', status: 'pending', amount: 5n });
    expect(openVendorBills([a, voided, pending]).map((l) => l.id)).toEqual(['a']);
  });

  it('remind: only an unpaid confirmed bill, once a day, three bills a day', () => {
    const open = line({ id: 'a', amount: 100n });
    expect(canRemindVendorBill(open, [open], now)).toBe(true);
    expect(canRemindVendorBill(open, [open, line({ kind: 'payment', amount: 100n })], now)).toBe(
      false,
    );
    expect(canRemindVendorBill(line({ status: 'pending' }), [], now)).toBe(false);
    expect(canRemindVendorBill(line({ status: 'rejected' }), [], now)).toBe(false);
    const recent = line({ id: 'r', lastRemindedAt: hoursAgo(3) });
    expect(canRemindVendorBill(recent, [recent], now)).toBe(false);
    const old = line({ id: 'o', lastRemindedAt: hoursAgo(25) });
    expect(canRemindVendorBill(old, [old], now)).toBe(true);
    const three = [1, 2, 3].map((n) => line({ id: `t${n}`, lastRemindedAt: hoursAgo(n) }));
    expect(canRemindVendorBill(open, [open, ...three], now)).toBe(false);
  });

  it('remind state: open, reminded, held by the daily cap, or nothing to nudge', () => {
    const open = line({ id: 'a', amount: 100n });
    expect(vendorRemindState(open, [open], now)).toBe('open');
    const recent = line({ id: 'r', amount: 100n, lastRemindedAt: hoursAgo(3) });
    expect(vendorRemindState(recent, [recent], now)).toBe('reminded');
    const three = [1, 2, 3].map((n) => line({ id: `t${n}`, lastRemindedAt: hoursAgo(n) }));
    // The 4th bill of the day: the cap, not "reminded", so the vendor is told to try tomorrow.
    expect(vendorRemindState(open, [open, ...three], now)).toBe('limit');
    // A paid bill is never "limit": there is nothing to nudge about.
    const paid = [open, line({ kind: 'payment', amount: 100n }), ...three];
    expect(vendorRemindState(open, paid, now)).toBe('none');
    expect(vendorRemindState(line({ status: 'pending' }), [], now)).toBe('none');
  });

  it('remind state: a bill covered only by a payment marked Not received is "disputed", not hidden', () => {
    const bill = line({ id: 'b', amount: 100n });
    const pay = line({ id: 'p', kind: 'payment', amount: 100n, disputedAt: hoursAgo(2) });
    expect(vendorRemindState(bill, [bill, pay], now)).toBe('disputed');
    // Marked received again, or a clean payment: just paid.
    expect(vendorRemindState(bill, [bill, { ...pay, disputedAt: null }], now)).toBe('none');
    // The business voids the disputed payment: the bill is open again.
    expect(vendorRemindState(bill, [bill, { ...pay, deleted: true }], now)).toBe('open');
  });

  it("business lines: the vendor login's own lines are not the business's", () => {
    const vendor = { memberId: 'mv' };
    expect(vendorLineByBusiness(line({ createdBy: 'mv' }), vendor)).toBe(false);
    expect(vendorLineByBusiness(line({ createdBy: 'owner' }), vendor)).toBe(true);
    expect(vendorLineByBusiness(line({ createdBy: 'owner' }), { memberId: null })).toBe(true);
  });

  it('vendor name hint: same name ignoring case and spaces; empty never matches', () => {
    const vendors = [{ name: 'Company B (vendor)' }];
    expect(vendorNameTaken(vendors, '  company b  (VENDOR) ')).toBe(true);
    expect(vendorNameTaken(vendors, 'Company C')).toBe(false);
    expect(vendorNameTaken(vendors, '   ')).toBe(false);
  });

  it('duplicate hint: same vendor, amount and date; rejected bills and itself do not count', () => {
    const a = line({ id: 'a', amount: 1200n, occurredOn: '2026-11-10' });
    const probe = { vendorId: 'v', amount: 1200n, occurredOn: '2026-11-10' };
    expect(duplicateVendorBill([a], probe)?.id).toBe('a');
    expect(duplicateVendorBill([a], { ...probe, ignoreId: 'a' })).toBeUndefined();
    expect(duplicateVendorBill([a], { ...probe, amount: 1201n })).toBeUndefined();
    expect(duplicateVendorBill([a], { ...probe, vendorId: 'w' })).toBeUndefined();
    expect(duplicateVendorBill([line({ ...a, status: 'rejected' })], probe)).toBeUndefined();
  });

  describe('queued changes show at once', () => {
    const state = mirrorWith([
      row(SyncTable.CompanyVendors, {
        id: 'v',
        name: 'Ravi',
        added_by: 'o',
        member_id: 'vm',
        version: 1,
      }),
      row(SyncTable.CompanyVendorEntries, {
        id: 'b',
        vendor_id: 'v',
        kind: 'bill',
        amount: '1200',
        occurred_on: '2026-11-10',
        status: 'pending',
        created_by: 'vm',
        version: 3,
        created_at: '2026-11-10T00:00:00Z',
      }),
      row(SyncTable.CompanyVendorEntries, {
        id: 'r',
        vendor_id: 'v',
        kind: 'bill',
        amount: '10',
        occurred_on: '2026-11-10',
        status: 'rejected',
        created_by: 'vm',
        version: 2,
        created_at: '2026-11-10T00:00:00Z',
      }),
      row(SyncTable.CompanyVendorEntries, {
        id: 'p',
        vendor_id: 'v',
        kind: 'payment',
        amount: '5',
        occurred_on: '2026-11-10',
        status: 'approved',
        created_by: 'o',
        received_at: '2026-11-11T00:00:00Z',
        version: 2,
        created_at: '2026-11-10T00:00:00Z',
      }),
    ]);
    const opts = { groupId: 'g', myMemberId: 'vm', isVendor: true };
    const get = (q: QueuedMutation[], id: string) =>
      materialiseVendors(state, q, opts).lines.find((l) => l.id === id)!;

    it('pulled details', () => {
      const s2 = mirrorWith([
        row(SyncTable.CompanyVendorEntries, {
          id: 'z',
          vendor_id: 'v',
          kind: 'bill',
          amount: '1',
          occurred_on: '2026-11-10',
          status: 'pending',
          created_by: 'vm',
          invoice_no: 'INV-9',
          project_id: 'site1',
          disputed_at: null,
          reply_note: 'ok',
          last_reminded_at: '2026-12-01T00:00:00Z',
        }),
      ]);
      const z = materialiseVendors(s2, [], opts).lines[0]!;
      expect([z.invoiceNo, z.projectId, z.replyNote, z.lastRemindedAt]).toEqual([
        'INV-9',
        'site1',
        'ok',
        '2026-12-01T00:00:00Z',
      ]);
    });
    it('edit only changes a pending bill', () => {
      const edit = (id: string) =>
        queued(
          'company_vendor_entry.update',
          {
            entryId: id,
            amountMinor: '999',
            occurredOn: '2026-11-12',
            note: 'n',
            invoiceNo: 'I1',
            expectedVersion: 3,
          },
          1,
        );
      expect(get([edit('b')], 'b')).toMatchObject({
        amount: 999n,
        invoiceNo: 'I1',
        occurredOn: '2026-11-12',
      });
      expect(get([edit('r')], 'r').amount).toBe(10n);
    });
    it('"not received" clears received; "received" clears the dispute', () => {
      const disputed = get(
        [queued('company_vendor_entry.dispute', { entryId: 'p', note: 'no cash' }, 1)],
        'p',
      );
      expect(disputed).toMatchObject({ disputeNote: 'no cash', receivedAt: null });
      expect(disputed.disputedAt).not.toBeNull();
      const back = get(
        [
          queued('company_vendor_entry.dispute', { entryId: 'p', note: 'no cash' }, 1),
          queued('company_vendor_entry.received', { entryId: 'p', received: true }, 2),
        ],
        'p',
      );
      expect(back.disputedAt).toBeNull();
      expect(back.receivedAt).not.toBeNull();
    });
    it('reply and remind', () => {
      expect(
        get([queued('company_vendor_entry.reply', { entryId: 'r', note: 'attached' }, 1)], 'r')
          .replyNote,
      ).toBe('attached');
      expect(
        get([queued('company_vendor_entry.remind', { entryId: 'b' }, 1)], 'b').lastRemindedAt,
      ).toBe('2026-11-11T00:00:00Z');
    });
  });
});

describe('vendorDueBeforeBillDate', () => {
  it('flags a due date before the bill date only', () => {
    expect(vendorDueBeforeBillDate('2026-11-10', '2026-11-09')).toBe(true);
    expect(vendorDueBeforeBillDate('2026-11-10', '2026-11-10')).toBe(false);
    expect(vendorDueBeforeBillDate('2026-11-10', '2026-12-01')).toBe(false);
    expect(vendorDueBeforeBillDate('2026-11-10', '')).toBe(false);
    expect(vendorDueBeforeBillDate('2026-11-10', null)).toBe(false);
    expect(vendorDueBeforeBillDate('2026-11', '2026-01-01')).toBe(false);
  });
});
