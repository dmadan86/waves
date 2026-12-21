// @vitest-environment happy-dom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AmountSheet,
  DateAnswer,
  FlowShell,
  Pick,
  RecordMissing,
  RenameSheet,
  StatusPill,
  TextAnswer,
  useWealthMoney,
} from '@/components/wealth/parts';
import { activeStrings } from '@/i18n';
import { Text } from 'react-native';

import { mountB, skipTapGates } from './covD-F3-util';

const h = vi.hoisted(() => ({ hidden: false, hydrated: true, back: vi.fn() }));
vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/amountsHidden', () => ({ usePersonalAmountsHidden: () => ({ hidden: h.hidden }) }));
vi.mock('@/sync', () => ({ useSync: () => ({ hydrated: h.hydrated }) }));
vi.mock('@/lib/navigation', () => ({ router: { back: h.back, push: vi.fn() } }));

const t = activeStrings();

function Money({ a }: { a: bigint }) {
  const fmt = useWealthMoney();
  return <Text>{fmt(a, 'INR')}</Text>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('wealth parts', () => {
  it('formats money, dropping bare decimals, and masks when hidden', async () => {
    const m = await mountB(
      <>
        <Money a={150000n} />
        <Money a={150050n} />
      </>,
    );
    expect(m.text()).toContain('₹1,500');
    expect(m.text()).toContain('1,500.50');
    await m.unmount();
    h.hidden = true;
    const m2 = await mountB(<Money a={150000n} />);
    expect(m2.text()).not.toContain('1,500');
    h.hidden = false;
    await m2.unmount();
  });

  it('FlowShell shows progress, closes and skips', async () => {
    const skip = vi.fn();
    const m = await mountB(
      <FlowShell
        title="What is it?"
        index={1}
        total={4}
        onSkip={skip}
        note="A note"
        icon="home-outline"
      >
        <Text>child</Text>
      </FlowShell>,
    );
    expect(m.text()).toContain('What is it?');
    expect(m.text()).toContain('A note');
    await m.press(t.personalSetup.skip);
    expect(skip).toHaveBeenCalled();
    await m.press(t.common.close);
    expect(h.back).toHaveBeenCalled();
    await m.rerender(
      <FlowShell title="Q0" index={0} total={2}>
        <Text>x</Text>
      </FlowShell>,
    );
    expect(m.text()).toContain('Q0');
    await m.unmount();
  });

  it('Pick renders tiles with icons and chips without', async () => {
    const onPick = vi.fn();
    function Tiles() {
      const [v, setV] = useState<'a' | 'b'>('a');
      return (
        <Pick
          value={v}
          onPick={(x) => {
            onPick(x);
            setV(x);
          }}
          options={[
            { value: 'a', label: 'Alpha', icon: 'home-outline' },
            { value: 'b', label: 'Beta', icon: 'car-outline' },
          ]}
        />
      );
    }
    const m = await mountB(<Tiles />);
    await m.press('Beta');
    expect(onPick).toHaveBeenCalledWith('b');
    await m.rerender(
      <Pick
        onPick={onPick}
        options={[
          { value: 'x', label: 'Ex' },
          { value: 'y', label: 'Why' },
        ]}
      />,
    );
    expect(m.text()).toContain('Why');
    await m.unmount();
  });

  it('TextAnswer and DateAnswer edit, pick and clear', async () => {
    const onText = vi.fn();
    const onDate = vi.fn();
    const m = await mountB(
      <>
        <TextAnswer value="" onChange={onText} placeholder="Name" label="Name" bordered />
        <DateAnswer
          label="Start"
          value="2026-01-05"
          onChange={onDate}
          clearLabel="No date"
          min="2025-01-01"
          max="2027-01-01"
        />
      </>,
    );
    await m.type('Name', 'Hi');
    expect(onText).toHaveBeenCalledWith('Hi');
    await m.press('No date');
    expect(onDate).toHaveBeenCalledWith(null);
    await m.press('Start');
    await m.press('dismiss-date');
    await m.press('Start');
    await m.press('pick-date');
    expect(onDate).toHaveBeenCalledWith('2026-05-17');
    await m.unmount();
  });

  it('StatusPill renders every tone', async () => {
    const m = await mountB(
      <>
        {(['positive', 'warning', 'negative', 'neutral'] as const).map((tone) => (
          <StatusPill key={tone} label={tone} tone={tone} />
        ))}
      </>,
    );
    expect(m.text()).toContain('negative');
    await m.unmount();
  });

  it('AmountSheet saves an amount with date and note', async () => {
    // Both Saves press the same button kind within its 600ms tap gate; the gate reads
    // the Date.now it saw at mount, so step the clock before mounting.
    skipTapGates();
    const onSave = vi.fn();
    const m = await mountB(
      <AmountSheet
        visible
        title="Rent"
        currency="INR"
        initial={50000n}
        withDate
        notePlaceholder="Note"
        saveLabel="Save it"
        onSave={onSave}
        onClose={() => undefined}
      />,
    );
    expect(m.text()).toContain('Rent');
    await m.type('Note', 'June');
    await m.press(t.wealth.today);
    await m.press('pick-date');
    await m.press('Save it');
    expect(onSave).toHaveBeenCalledWith(50000n, '2026-05-17', 'June');
    await m.rerender(
      <AmountSheet
        visible={false}
        title="Rent"
        currency="INR"
        saveLabel="Save it"
        onSave={onSave}
        onClose={() => undefined}
      />,
    );
    await m.rerender(
      <AmountSheet
        visible
        title="Rent"
        currency="INR"
        initial={70000n}
        saveLabel="Save it"
        onSave={onSave}
        onClose={() => undefined}
      />,
    );
    await m.press('Save it');
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith(70000n, expect.any(String), '');
    await m.unmount();
  });

  it('RenameSheet trims and saves', async () => {
    const onSave = vi.fn();
    const m = await mountB(
      <RenameSheet
        visible
        title="Rename"
        placeholder="New name"
        initial="Old"
        onSave={onSave}
        onClose={() => undefined}
      />,
    );
    await m.type('New name', '  Fresh  ');
    await m.press(t.common.save);
    expect(onSave).toHaveBeenCalledWith('Fresh');
    await m.unmount();
  });

  it('RecordMissing waits while hydrating then offers a way back', async () => {
    h.hydrated = false;
    const m = await mountB(<RecordMissing title="Rental" />);
    expect(m.text()).not.toContain(t.wealth.recordMissing);
    await m.unmount();
    h.hydrated = true;
    const m2 = await mountB(<RecordMissing title="Rental" />);
    expect(m2.text()).toContain(t.wealth.recordMissing);
    await m2.press(t.common.back);
    expect(h.back).toHaveBeenCalled();
    await m2.unmount();
  });
});
