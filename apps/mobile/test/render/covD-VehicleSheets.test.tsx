// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ExpenseSheet, FieldsSheet, RenewalSheet } from '@/components/wealth/VehicleSheets';
import { activeStrings, fill } from '@/i18n';

import { mountB, skipTapGates } from './covD-F3-util';

vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));

const t = activeStrings();
const v = t.vehicles;

beforeEach(() => {
  vi.restoreAllMocks();
  skipTapGates();
});

describe('vehicle sheets', () => {
  it('ExpenseSheet saves kind, amount, date and note', async () => {
    const save = vi.fn();
    const m = await mountB(<ExpenseSheet currency="INR" onSave={save} onClose={vi.fn()} />);
    await m.press(v.expenseKinds.service);
    await m.type(0, '1200');
    await m.press(t.wealth.today);
    await m.press('pick-date');
    await m.type(v.expenseNote, 'Oil');
    await m.press(t.common.save);
    expect(save).toHaveBeenCalledWith('service', 120000n, '2026-05-17', 'Oil');
    await m.unmount();
  });

  it('RenewalSheet: new "other" renewal with label, reminder, policy, provider, amount', async () => {
    const save = vi.fn();
    const m = await mountB(
      <RenewalSheet initial={null} currency="INR" onSave={save} onClose={vi.fn()} />,
    );
    await m.press(t.common.save); // no due date yet
    expect(save).not.toHaveBeenCalled();
    const other = m
      .all(/./)
      .find((n) => n.getAttribute('role') === 'button' && /other/i.test(n.textContent ?? ''));
    other?.click();
    await m.press(v.dueDate);
    await m.press('pick-date');
    await m.press(fill(v.remindDaysValue, { n: 30 }));
    await m.type(v.policyNumber, ' P-1 ');
    await m.type(v.provider, ' Acme ');
    const amount = m.inputs().find((i) => i.getAttribute('aria-label') === v.renewalAmount)
      ? v.renewalAmount
      : m.inputs().length - 1;
    await m.type(amount, '500');
    await m.press(t.common.save);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        dueDate: '2026-05-17',
        remindDaysBefore: 30,
        policyNumber: 'P-1',
        provider: 'Acme',
      }),
    );
    await m.unmount();
  });

  it('RenewalSheet edits an existing renewal, clears the date, deletes', async () => {
    const save = vi.fn();
    const del = vi.fn();
    const initial = {
      id: 'r1',
      kind: 'other',
      label: 'Toll tag',
      dueDate: '2026-08-01',
      remindDaysBefore: 45,
      policyNumber: null,
      provider: null,
      amount: 900,
    };
    const m = await mountB(
      <RenewalSheet
        initial={initial as never}
        currency="INR"
        onSave={save}
        onDelete={del}
        onClose={vi.fn()}
      />,
    );
    expect(m.text()).toContain(fill(v.remindDaysValue, { n: 45 }));
    await m.type(v.renewalLabel, ' ');
    await m.press(t.common.save);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1', label: null, amount: 900 }),
    );
    await m.press(v.notSet);
    await m.press(t.common.delete);
    expect(del).toHaveBeenCalled();
    await m.unmount();
  });

  it('FieldsSheet with two fields, and the note variant', async () => {
    const save = vi.fn();
    const m = await mountB(
      <FieldsSheet
        title="Plate"
        first={{ label: 'Number', value: 'KA01' }}
        second={{ label: 'Model', value: '' }}
        numeric
        onSave={save}
        onClose={vi.fn()}
      />,
    );
    await m.type('Model', ' Swift ');
    await m.press(t.common.save);
    expect(save).toHaveBeenCalledWith('KA01', 'Swift');
    await m.unmount();
    const m2 = await mountB(
      <FieldsSheet
        title="Note"
        first={{ label: 'Note', value: ' hi ' }}
        note
        onSave={save}
        onClose={vi.fn()}
      />,
    );
    await m2.press(t.common.save);
    expect(save).toHaveBeenLastCalledWith('hi', '');
    await m2.unmount();
  });
});
