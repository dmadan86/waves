// @vitest-environment happy-dom
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PastTenantSheet } from '@/components/wealth/PastTenantSheet';
import {
  keepPhotosOnPhone,
  MAX_PENDING_PHOTOS,
  PendingPhotos,
} from '@/components/wealth/PendingPhotos';
import { ResumeVehicleMoves } from '@/components/wealth/ResumeVehicleMoves';
import { TenantHistory } from '@/components/wealth/TenantHistory';
import { activeStrings, fill } from '@/i18n';
import type { PendingPhoto } from '@/lib/pendingPhotos';

import { flush, mountB, skipTapGates } from './covD-F3-util';

const h = vi.hoisted(() => ({
  attachDoc: vi.fn(async (..._a: unknown[]) => undefined),
  report: vi.fn(),
  pickPhoto: vi.fn(async (): Promise<unknown> => null),
  pickImage: vi.fn(async (): Promise<unknown> => null),
  moves: [] as unknown[],
  resume: vi.fn(async () => undefined),
  records: [] as unknown[],
}));
vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/propertyDocs', () => ({ attachDoc: h.attachDoc, readMoves: async () => h.moves }));
vi.mock('@/lib/observability', () => ({ reportHandled: h.report }));
vi.mock('@/lib/image', () => ({ pickReceiptPhoto: h.pickPhoto, pickReceiptImage: h.pickImage }));
vi.mock('expo-file-system', () => ({
  File: class {
    size = 42;
  },
}));
vi.mock('@/data/personalWealth', () => ({ useRentalStore: () => ({ records: h.records }) }));
vi.mock('@/data/vehicles', () => ({ resumeMove: h.resume }));

const t = activeStrings();
const w = t.wealth;
const v = t.vehicles;

beforeEach(() => {
  vi.restoreAllMocks();
  skipTapGates();
  h.attachDoc.mockClear();
  h.report.mockClear();
});

describe('PastTenantSheet', () => {
  it('fills a past tenant with a part-kept deposit and saves', async () => {
    const save = vi.fn();
    const m = await mountB(
      <PastTenantSheet
        visible
        currency="INR"
        today="2026-06-01"
        others={[]}
        depositNoun="deposit"
        onClose={vi.fn()}
        onSave={save}
      />,
    );
    await m.type(w.tenantNameQ, ' Old Tenant ');
    await m.type(1, '10000');
    await m.press(w.frequencies.yearly);
    await m.press(w.fromDate);
    await m.press('pick-date');
    await m.type(2, '50000');
    expect(m.text()).toContain(w.returned);
    await m.type(3, '30000');
    expect(m.text()).toContain(w.kept);
    const toggle = m.find(w.markAllReceived);
    toggle?.click();
    await flush(2);
    await m.press(w.save);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Old Tenant',
        rent: 1000000n,
        frequency: 'yearly',
        from: '2026-05-17',
        to: '2026-06-01',
        deposit: 5000000n,
        depositReturned: 3000000n,
      }),
    );
    await m.unmount();
  });

  it('flags dates in the wrong order and clears the start', async () => {
    const save = vi.fn();
    const m = await mountB(
      <PastTenantSheet
        visible
        currency="INR"
        today="2026-05-01"
        others={[]}
        depositNoun="bond"
        onClose={vi.fn()}
        onSave={save}
      />,
    );
    await m.press(w.fromDate);
    await m.press('pick-date');
    expect(m.text()).toContain(w.errOrder);
    await m.press('-');
    expect(m.text()).not.toContain(w.errOrder);
    await m.unmount();
  });
});

describe('PendingPhotos', () => {
  function Host({ start = [] as PendingPhoto[], disabled = false }) {
    const [photos, setPhotos] = useState<PendingPhoto[]>(start);
    return (
      <PendingPhotos
        photos={photos}
        onChange={setPhotos}
        disabled={disabled}
        onPickingChange={vi.fn()}
      />
    );
  }

  it('adds from camera and library, removes, reports a failed pick', async () => {
    const m = await mountB(<Host />);
    h.pickPhoto.mockImplementationOnce(async () => ({
      uri: 'file:///a.jpg',
      mimeType: 'image/jpeg',
    }));
    await m.press(t.personalReceipt.camera);
    h.pickImage.mockImplementationOnce(async () => ({
      uri: 'file:///b.webp',
      mimeType: 'image/webp',
    }));
    await m.press(t.personalReceipt.library);
    expect(m.find(fill(v.removePhoto, { n: 2 }))).toBeTruthy();
    await m.press(fill(v.removePhoto, { n: 1 }));
    expect(m.find(fill(v.removePhoto, { n: 2 }))).toBeNull();
    h.pickPhoto.mockImplementationOnce(async () => {
      throw new Error('denied');
    });
    await m.press(t.personalReceipt.camera);
    expect(h.report).toHaveBeenCalledWith(expect.any(Error), 'vehicles.add.pickPhoto');
    await m.unmount();
  });

  it('a full set stops adding', async () => {
    const full = Array.from({ length: MAX_PENDING_PHOTOS }, (_, i) => ({
      key: `k${i}`,
      uri: `u${i}`,
    }));
    const m = await mountB(<Host start={full} />);
    const before = h.pickPhoto.mock.calls.length;
    await m.press(t.personalReceipt.camera);
    expect(h.pickPhoto.mock.calls.length).toBe(before);
    await m.unmount();
  });

  it('keepPhotosOnPhone names each photo and counts failures', async () => {
    h.attachDoc
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error('disk');
      });
    const failed = await keepPhotosOnPhone(
      'v1',
      [
        { key: 'a', uri: 'file:///a', mime: 'image/webp' },
        { key: 'b', uri: 'file:///b' },
      ],
      'Car',
      'vehicles.keep',
      { id: 'rc' },
    );
    expect(failed).toBe(1);
    expect(h.attachDoc).toHaveBeenCalledWith(
      'v1',
      expect.objectContaining({ name: expect.stringMatching(/^Car .* 1\.webp$/), size: 42 }),
      { id: 'rc' },
    );
    expect(h.report).toHaveBeenCalledWith(expect.any(Error), 'vehicles.keep');
  });
});

describe('TenantHistory', () => {
  it('lists tenants with deposit outcomes and opens payments', async () => {
    const row = (id: string, deposit: string, end: string | null, payments: unknown[] = []) => ({
      tenancy: { id, tenantName: `T-${id}`, depositKept: 1000n },
      start: '2025-01-01',
      end,
      received: 500000n,
      payments,
      deposit,
    });
    const add = vi.fn();
    const rows = [
      row('a', 'held', null, [{ id: 'p1', date: '2026-01-05', amount: 2000000n }]),
      row('b', 'none', '2025-06-30'),
      row('c', 'returned', '2025-03-30'),
      row('d', 'kept', '2025-02-28'),
      row('e', 'partial', '2025-01-30'),
    ];
    const m = await mountB(<TenantHistory rows={rows as never} currency="INR" onAddPast={add} />);
    expect(m.text()).toContain(w.depositHeldNow);
    expect(m.text()).toContain(w.depositNone);
    expect(m.text()).toContain(w.currentTenant);
    await m.press(w.addPastTenant);
    expect(add).toHaveBeenCalled();
    await m.press(new RegExp('^T-a '));
    expect(m.text()).toContain(`${w.paymentsOf} · T-a`);
    await m.press(t.common.close);
    await m.press(new RegExp('^T-b '));
    expect(m.text()).toContain(w.noPayments);
    await m.unmount();
  });
});

describe('ResumeVehicleMoves', () => {
  it('resumes a started move once its source has records', async () => {
    h.moves = [
      { sourceId: 's1', targetSpace: 'g1', sourceSpace: null, step: 'copied' },
      { sourceId: 's2', targetSpace: null, sourceSpace: 'g2', step: 'start' },
    ];
    h.records = [];
    const m = await mountB(<ResumeVehicleMoves />);
    await flush(3);
    expect(h.resume).toHaveBeenCalledTimes(1);
    await m.unmount();
  });
});
