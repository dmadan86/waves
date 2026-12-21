// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DetailsCard, dialable } from '@/components/wealth/RentalExtras';
import { activeStrings } from '@/i18n';

import { mountB } from './covD-F3-util';

const writes = vi.hoisted(() => ({
  saveTenancy: vi.fn(async () => undefined),
  saveProperty: vi.fn(async () => undefined),
}));
vi.mock('@/data/personalWealth', () => ({ useWealthWrites: () => writes }));
vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/secretScreen', () => ({ usePreventCapture: () => undefined }));

const t = activeStrings();
const w = t.wealth;

const prop = {
  id: 'p1',
  name: 'Flat',
  currency: 'INR',
  address: '18 Lake Road',
  note: 'line1\nline2\nline3\nline4 '.repeat(3),
  maintenance: 150000n,
  maintenanceFrequency: 'monthly',
  customFields: [{ key: 'Wifi', value: 'abc123' }],
} as never;
const tenancy = {
  id: 'ten1',
  propertyId: 'p1',
  tenantName: 'Ravi',
  tenantPhone: '+91 98765 43210',
  contacts: [{ label: 'Ravi', phone: '+91 98765 43210' }],
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  occupants: 2,
} as never;

beforeEach(() => {
  writes.saveTenancy.mockClear();
  writes.saveProperty.mockClear();
});

describe('dialable', () => {
  it('keeps digits and a leading plus', () => {
    expect(dialable('+91 98765-43210')).toBe('+919876543210');
    expect(dialable('(022) 1234')).toBe('0221234');
  });
});

describe('DetailsCard editing', () => {
  it('shows tenancy lines and expands a long note', async () => {
    const m = await mountB(<DetailsCard prop={prop} tenancy={tenancy} groupId="g1" />);
    expect(m.text()).toContain('18 Lake Road');
    expect(m.text()).toContain('Wifi');
    expect(m.has(`${w.notesLabel} ${w.showMore}`)).toBe(true);
    await m.press(`${w.notesLabel} ${w.showMore}`);
    expect(m.has(`${w.notesLabel} ${w.showLess}`)).toBe(true);
    // Clear the end date -> open ended.
    await m.press(w.openEnded);
    expect(writes.saveTenancy).toHaveBeenCalledWith(expect.objectContaining({ endDate: null }));
    await m.press(`${w.callTenant} Ravi +91 98765 43210`);
    await m.unmount();
  });

  it('edits the address through the multiline sheet', async () => {
    const m = await mountB(<DetailsCard prop={prop} tenancy={tenancy} />);
    await m.press(`${w.addressLabel} 18 Lake Road`);
    expect(m.text()).toContain(w.addressSub);
    await m.type(w.addressLabel, ' 20 Hill Street ');
    await m.press(t.common.save);
    expect(writes.saveProperty).toHaveBeenCalledWith(
      expect.objectContaining({ address: '20 Hill Street' }),
    );
    await m.unmount();
  });

  it('edits contacts: add, type, remove, save', async () => {
    const m = await mountB(<DetailsCard prop={prop} tenancy={tenancy} />);
    await m.press(`Ravi +91 98765 43210`);
    expect(m.text()).toContain(w.contactsSub);
    await m.press(w.addContact);
    const names = m.inputs().filter((i) => i.placeholder === w.contactName);
    expect(names.length).toBe(2);
    await m.type(2, 'Owner');
    await m.type(3, '12345');
    await m.press(`${w.clearField} ${w.contactPhone}`, 1);
    await m.press(w.removeContact, 1);
    await m.press(t.common.save);
    expect(writes.saveTenancy).toHaveBeenCalledWith(
      expect.objectContaining({ tenantPhone: '+91 98765 43210' }),
    );
    await m.unmount();
  });

  it('steps occupants and saves', async () => {
    const m = await mountB(<DetailsCard prop={prop} tenancy={tenancy} />);
    await m.press(`${w.occupantsLabel} 2`);
    await m.press(w.occupantsMore);
    await m.press(w.occupantsMore);
    await m.press(w.occupantsFewer);
    expect(m.has(`${w.occupantsLabel} 3`)).toBe(true);
    await m.press(t.common.save);
    expect(writes.saveTenancy).toHaveBeenCalledWith(expect.objectContaining({ occupants: 3 }));
    await m.unmount();
  });

  it('edits maintenance frequency and custom fields', async () => {
    const m2 = await mountB(<DetailsCard prop={prop} tenancy={null} />);
    await m2.press(new RegExp(`^${w.maintenanceLabel} `));
    expect(m2.text()).toContain(w.maintenanceSub);
    await m2.press(w.frequencies.yearly);
    await m2.press(t.common.save);
    expect(writes.saveProperty).toHaveBeenCalledWith(
      expect.objectContaining({ maintenanceFrequency: 'yearly' }),
    );
    await m2.press('Wifi abc123');
    expect(m2.text()).toContain(w.customSub);
    await m2.press(w.addCustom);
    await m2.type(w.customKey, 'Gas');
    await m2.press(w.removeCustom);
    await m2.press(t.common.cancel);
    await m2.unmount();
  });

  it('notes open the dictation sheet; empty contacts line for a tenancy without phones', async () => {
    const bare = {
      ...(tenancy as object),
      contacts: [],
      tenantPhone: null,
      endDate: null,
      occupants: null,
    } as never;
    const m = await mountB(
      <DetailsCard
        prop={
          {
            ...(prop as object),
            customFields: [],
            note: '',
            address: null,
            maintenance: null,
          } as never
        }
        tenancy={bare}
      />,
    );
    expect(m.text()).toContain(w.notAdded);
    expect(m.text()).toContain(w.openEnded);
    await m.press(`${w.contactsTitle} ${w.notAdded}`);
    expect(m.text()).toContain(w.contactsSub);
    await m.press(t.common.cancel);
    await m.press(`${w.notesLabel} ${w.notAdded}`);
    expect(m.text()).toContain(w.notesSub);
    await m.press(t.common.save);
    expect(writes.saveProperty).toHaveBeenCalledWith(expect.objectContaining({ note: null }));
    await m.press(new RegExp(`^${w.agreementStart} `));
    await m.press('dismiss-date');
    await m.press(new RegExp(`^${w.agreementStart} `));
    await m.press('pick-date');
    expect(writes.saveTenancy).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-05-17' }),
    );
    await m.press(new RegExp(`^${w.agreementEnd} `));
    await m.press('pick-date');
    expect(writes.saveTenancy).toHaveBeenCalledWith(
      expect.objectContaining({ endDate: '2026-05-17' }),
    );
    await m.unmount();
  });
});
