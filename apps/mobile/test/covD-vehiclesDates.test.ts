import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeVehicle, encodeLicence, encodeVehicle, encodeDate } from '@waves/core';

import { render, resetHarness } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});

const s = vi.hoisted(() => ({
  records: [] as { id: string; record_kind: string; data: unknown }[],
  me: 'm1' as string | null,
  isPro: false,
  ownCount: 0,
  upsert: vi.fn(async (..._a: unknown[]) => undefined),
  del: vi.fn(async (..._a: unknown[]) => undefined),
  moves: [] as unknown[],
  saveMove: vi.fn(async (..._a: unknown[]) => undefined),
  rekey: vi.fn(async (..._a: unknown[]) => undefined),
  uuid: 0,
  personal: [] as { id: string; record_kind: string; data: unknown }[],
  festivalsOn: ['diwali'],
  occ: vi.fn((o: unknown) => [o]),
  mutate: vi.fn(),
}));

vi.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++s.uuid}` }));
vi.mock('@/data/personalWealth', () => ({
  useMyMemberId: () => s.me,
  useRentalStore: () => ({ records: s.records, upsert: s.upsert, del: s.del }),
}));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPro: s.isPro }) }));
vi.mock('@/lib/vehiclePlan', async (orig) => ({
  ...(await orig<typeof import('../src/lib/vehiclePlan')>()),
  ownActiveVehicles: () => s.ownCount,
}));
vi.mock('@/lib/propertyDocs', () => ({
  readMoves: async () => s.moves,
  rekeyDocs: s.rekey,
  saveMove: s.saveMove,
}));
vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  allOccurrences: s.occ,
}));
vi.mock('@/data/personal', () => ({
  localIsoDate: () => '2026-12-17',
  usePersonalRecords: () => s.personal,
  useUpsertPersonalRecord: () => ({ isPending: true, mutate: s.mutate }),
}));
vi.mock('@/lib/dateReminders/store', () => ({
  useDatePrefs: () => ({ festivalsOn: s.festivalsOn }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));

const v = await import('../src/data/vehicles');
const d = await import('../src/data/personalDates');

const draft = {
  type: 'car',
  name: 'Swift',
  registration: 'KA01',
  makeModel: null,
  year: 2020,
  fuel: 'petrol',
  currency: 'INR',
  renewals: [],
} as never;

function vehicleRecord(id: string, name: string) {
  const { id: _i, ...rest } = {
    id,
    type: 'car',
    name,
    registration: null,
    makeModel: null,
    year: null,
    fuel: 'petrol',
    currency: 'INR',
    renewals: [],
    status: 'active',
    odometer: null,
    notes: null,
    customFields: [],
  };
  return { id, record_kind: 'vehicle', data: encodeVehicle(rest as never) };
}

beforeEach(() => {
  resetHarness();
  s.records = [];
  s.me = 'm1';
  s.isPro = false;
  s.ownCount = 0;
  s.upsert.mockClear();
  s.del.mockClear();
  s.saveMove.mockClear();
  s.rekey.mockClear();
  s.moves = [];
  s.uuid = 0;
});

describe('vehicles', () => {
  it('decodes vehicles sorted by name and licences', () => {
    s.records = [
      vehicleRecord('v2', 'Zen'),
      vehicleRecord('v1', 'Alto'),
      {
        id: 'l1',
        record_kind: 'licence',
        data: encodeLicence({
          holderName: 'Me',
          number: 'DL-1',
          licenceClass: null,
          expiry: '2030-01-01',
          remindDaysBefore: 30,
          vehicleIds: [],
        } as never),
      },
      { id: 't1', record_kind: 'txn', data: {} },
    ];
    const store = render(() => v.usePersonalVehicles());
    expect(store.vehicles.map((x) => x.name)).toEqual(['Alto', 'Zen']);
    expect(store.licences.map((x) => x.id)).toEqual(['l1']);
    s.ownCount = 3;
    expect(render(() => v.useOwnVehicleCount())).toBe(3);
  });

  it('creates a vehicle under the free cap and refuses past it', async () => {
    const w = render(() => v.useVehicleWrites());
    await expect(w.createVehicle(draft)).resolves.toBe('uuid-1');
    const [id, kind, data] = s.upsert.mock.calls[0]!;
    expect([id, kind]).toEqual(['uuid-1', 'vehicle']);
    expect(decodeVehicle('uuid-1', data as never)).toMatchObject({
      name: 'Swift',
      status: 'active',
      odometer: null,
    });
    s.ownCount = 2;
    await expect(w.createVehicle(draft)).rejects.toThrow(v.FREE_VEHICLE_CAP_ERROR);
    s.isPro = true;
    const pro = render(() => v.useVehicleWrites());
    await expect(pro.createVehicle({ ...(draft as object), odometer: 120 } as never)).resolves.toBe(
      'uuid-2',
    );
  });

  it('counts a create in flight against the cap and releases it on failure', async () => {
    s.ownCount = 1;
    let release!: () => void;
    s.upsert.mockImplementationOnce(
      () => new Promise<undefined>((r) => (release = () => r(undefined))),
    );
    const w = render(() => v.useVehicleWrites());
    const first = w.createVehicle(draft);
    await expect(w.createVehicle(draft)).rejects.toThrow(v.FREE_VEHICLE_CAP_ERROR);
    release();
    await first;
    s.upsert.mockRejectedValueOnce(new Error('disk'));
    await expect(w.createVehicle(draft)).rejects.toThrow('disk');
    await expect(w.createVehicle(draft)).resolves.toMatch(/^uuid-/);
  });

  it('saves, deletes and records a vehicle expense as an ordinary txn', async () => {
    const w = render(() => v.useVehicleWrites('sp'));
    const vehicle = { id: 'v1', name: 'Swift', currency: 'INR' } as never;
    await w.saveVehicle({ ...(vehicle as object), type: 'car', renewals: [] } as never);
    expect(s.upsert.mock.calls[0]!.slice(0, 2)).toEqual(['v1', 'vehicle']);
    await w.saveLicence({
      id: 'l1',
      holderName: 'Me',
      number: 'X',
      licenceClass: null,
      expiry: null,
      remindDaysBefore: 30,
      vehicleIds: [],
    } as never);
    expect(s.upsert.mock.calls[1]!.slice(0, 2)).toEqual(['l1', 'licence']);
    await w.deleteRecord('v1');
    expect(s.del).toHaveBeenCalledWith('v1');
    await w.addExpense(vehicle, 'fuel' as never, 2500n, '2026-12-01', '', 'Fuel');
    const [, kind, data] = s.upsert.mock.calls[2]!;
    expect(kind).toBe('txn');
    expect(JSON.stringify(data, (_k, x) => (typeof x === 'bigint' ? x.toString() : x))).toContain(
      'v1',
    );
  });

  it('moves a vehicle: saved into the target, docs rekeyed, source removed last', async () => {
    const target = {
      records: [],
      upsert: vi.fn(async (..._a: unknown[]) => undefined),
      del: vi.fn(),
    };
    const source = { records: [], upsert: vi.fn(), del: vi.fn(async () => undefined) };
    const vehicle = {
      id: 'v1',
      name: 'Swift',
      type: 'car',
      currency: 'INR',
      renewals: [],
    } as never;
    await v.moveVehicle(vehicle, {
      source: source as never,
      target: target as never,
      targetSpace: 'sp',
      sourceSpace: null,
      from: 'Personal',
    });
    expect(target.upsert.mock.calls[0]![0]).toBe('uuid-1');
    expect(s.rekey).toHaveBeenCalledWith('v1', 'uuid-1');
    expect(source.del).toHaveBeenCalledWith('v1');
    expect(s.saveMove.mock.calls[0]![0]).toMatchObject({ from: 'Personal', step: 'start' });
    expect(s.saveMove.mock.calls.at(-1)![1]).toBe(true);
  });

  it('a retried move reuses its stored target id and origin', async () => {
    s.moves = [
      {
        sourceId: 'v1',
        targetId: 't-old',
        sourceSpace: null,
        targetSpace: 'sp',
        step: 'written',
        from: 'Home',
      },
    ];
    const target = { records: [], upsert: vi.fn(), del: vi.fn() };
    const source = { records: [], upsert: vi.fn(), del: vi.fn(async () => undefined) };
    await v.moveVehicle({ id: 'v1' } as never, {
      source: source as never,
      target: target as never,
      targetSpace: 'sp',
      sourceSpace: null,
      from: 'Personal',
    });
    expect(target.upsert).not.toHaveBeenCalled();
    expect(s.rekey).toHaveBeenCalledWith('v1', 't-old');
  });

  it('resumes a move from the source store, or drops one whose vehicle is gone', async () => {
    const target = {
      records: [],
      upsert: vi.fn(async (..._a: unknown[]) => undefined),
      del: vi.fn(),
    };
    const source = {
      records: [vehicleRecord('v1', 'Swift')],
      upsert: vi.fn(),
      del: vi.fn(async () => undefined),
    };
    await v.resumeMove(
      { sourceId: 'v1', targetId: 't1', sourceSpace: null, targetSpace: 'sp', step: 'start' },
      source as never,
      target as never,
    );
    expect(target.upsert.mock.calls[0]![0]).toBe('t1');
    expect(source.del).toHaveBeenCalledWith('v1');

    s.saveMove.mockClear();
    const gone = {
      sourceId: 'vX',
      targetId: 't2',
      sourceSpace: null,
      targetSpace: 'sp',
      step: 'start',
    } as const;
    await v.resumeMove(gone, source as never, target as never);
    expect(s.saveMove).toHaveBeenCalledWith(gone, true);

    target.upsert.mockClear();
    await v.resumeMove(
      { ...gone, step: 'rekeyed', from: 'Home' },
      source as never,
      target as never,
    );
    expect(target.upsert).not.toHaveBeenCalled();
    expect(source.del).toHaveBeenCalledWith('vX');
  });
});

describe('personal dates', () => {
  const rec = (id: string, month: number, day: number) => ({
    id,
    record_kind: 'date',
    data: encodeDate({ title: id, month, day, kind: 'birthday', year: null } as never),
  });
  it('sorts soonest first, wrapping past dates to next year', () => {
    s.personal = [
      rec('nov', 11, 2),
      rec('jan', 1, 5),
      rec('dec20', 12, 20),
      rec('today', 12, 17),
      { id: 'x', record_kind: 'txn', data: {} },
    ];
    expect(render(() => d.usePersonalDates()).map((x) => x.id)).toEqual([
      'today',
      'dec20',
      'jan',
      'nov',
    ]);
  });
  it('lists occurrences without festivals, reminders with the chosen ones', () => {
    s.personal = [rec('a', 3, 1)];
    s.occ.mockClear();
    render(() => d.useDateOccurrences());
    expect(s.occ.mock.calls[0]![0]).toMatchObject({
      country: 'IN',
      festivalsOn: [],
      todayIso: '2026-12-17',
    });
    render(() => d.useReminderOccurrences());
    expect(s.occ.mock.calls[1]![0]).toMatchObject({ festivalsOn: ['diwali'] });
  });
  it('saves a date through the personal store with callbacks', () => {
    const done = vi.fn();
    const { save, isPending } = render(() => d.useSaveDate());
    expect(isPending).toBe(true);
    save({ title: 'Mum', month: 4, day: 9, kind: 'birthday', year: null } as never, done);
    const [input, opts] = s.mutate.mock.calls[0]!;
    expect(input).toMatchObject({ recordId: undefined, recordKind: 'date' });
    expect(opts).toEqual({ onSuccess: done, onError: undefined });
  });
});
