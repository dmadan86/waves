// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { PayeeSheet } from '@/components/expense/PayeeSheet';
import { PayersEditor, usePayersState } from '@/components/expense/PayersEditor';
import {
  SplitEntryField,
  SplitKindChips,
  SplitKindSegments,
  SplitParticipants,
} from '@/components/expense/SplitEditor';
import type { MemberRow } from '@/data/types';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { SplitKind } from '@/lib/split';

import { mount } from './covD-F4-util';

vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));

const t = STRINGS_BY_LANGUAGE.en;

const member = (id: string, name: string, profile: string | null = null): MemberRow =>
  ({
    id,
    group_id: 'g',
    profile_id: profile,
    ghost_name: name,
    role: 'member',
    profile: profile ? { display_name: name } : null,
  }) as never;

const members = [member('a', 'Asha', 'pa'), member('b', 'Ravi'), member('c', 'Kim')];

function Payers({ initial }: { initial: Map<string, bigint> }) {
  const s = usePayersState({
    amount: 9000n,
    currency: 'INR',
    seed: 'x',
    initial: initial as never,
  });
  return (
    <PayersEditor
      members={members}
      viewerId="pa"
      payers={s.payers}
      paidText={s.paidText}
      manyPayers={s.many}
      amount={9000n}
      currency="INR"
      message={s.problem ? 'Not balanced' : null}
      onToggle={s.toggle}
      onEntry={s.entry}
      onEvenly={s.evenly}
      onMany={s.setManyPayers}
    />
  );
}

describe('PayersEditor + usePayersState', () => {
  it('switches to several payers, splits evenly, types and collapses', async () => {
    const d = await mount(<Payers initial={new Map([['a', 9000n]])} />);
    expect(d.has(t.expense.paidBySeveral)).toBe(true);
    await d.tap(t.expense.paidBySeveral);
    expect(d.has(t.expense.paidByOne)).toBe(true);
    await d.tap(`${t.paidBy}: Ravi`);
    expect(d.has(t.expense.splitPaidEvenly)).toBe(true);
    const inputs = () => Array.from(document.querySelectorAll('input'));
    expect(inputs().length).toBe(2);
    await d.input(0, '20');
    await d.tap(t.expense.splitPaidEvenly);
    expect(inputs().map((i) => i.value)).toEqual(['45.00', '45.00']);
    await d.tap(t.expense.paidByOne);
    expect(inputs().length).toBe(0);
  });

  it('shows the problem message once there is a total', async () => {
    const d = await mount(
      <PayersEditor
        members={members}
        viewerId={null}
        payers={
          new Map([
            ['a', 10n],
            ['zz', 5n],
          ]) as never
        }
        paidText={{}}
        manyPayers
        amount={100n}
        currency="INR"
        message="Off by 85"
        leading={null}
        onToggle={() => {}}
        onEntry={() => {}}
        onEvenly={() => {}}
        onMany={() => {}}
      />,
    );
    expect(d.has('Off by 85')).toBe(true);
    expect(d.has(t.misc.someone)).toBe(true);
  });
});

describe('SplitEditor', () => {
  it('entry fields sanitise exact amounts and label kinds', async () => {
    const onChange = vi.fn();
    const d = await mount(
      <>
        <SplitEntryField
          kind={SplitKind.Exact}
          currency="INR"
          value=""
          onChange={onChange}
          name="Asha"
        />
        <SplitEntryField
          kind={SplitKind.Percent}
          currency="INR"
          value=""
          onChange={onChange}
          name="Ravi"
        />
        <SplitEntryField
          kind={SplitKind.Shares}
          currency="INR"
          value=""
          onChange={onChange}
          name="Kim"
        />
      </>,
    );
    await d.input("Ravi's percentage", '50');
    expect(onChange).toHaveBeenLastCalledWith('50');
    await d.input(0, '12.345');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('12.34');
    expect(d.labels()).toContain("Kim's shares");
  });

  it('chips and segments change kind', async () => {
    const onChange = vi.fn();
    const d = await mount(
      <>
        <SplitKindChips value={SplitKind.Shares} onChange={onChange} />
        <SplitKindSegments value={SplitKind.Equal} onChange={onChange} allowExact={false} />
      </>,
    );
    await d.tap(t.expense.percent);
    expect(onChange).toHaveBeenCalledWith(SplitKind.Percent);
    await d.tap(t.expense.exactly);
    expect(onChange).toHaveBeenCalledWith(SplitKind.Exact);
    await d.tap(t.expense.shares, -1);
    expect(onChange).toHaveBeenLastCalledWith(SplitKind.Shares);
  });

  it('participants: plain list, select all, family grouping', async () => {
    const onToggle = vi.fn();
    const onSelectAll = vi.fn();
    const onToggleFamily = vi.fn();
    const onEntryChange = vi.fn();
    const d = await mount(
      <SplitParticipants
        members={members}
        viewerId="pa"
        participants={['a', 'b']}
        onToggle={onToggle}
        splitKind={SplitKind.Shares}
        entries={{ a: '2' }}
        onEntryChange={onEntryChange}
        currency="INR"
        amount={9000n}
        lineAmount={() => 4500n}
        splitIssue="Shares must add up"
        onSelectAll={onSelectAll}
      />,
    );
    expect(d.has('Shares must add up')).toBe(true);
    await d.tap(t.expense.selectAll);
    expect(onSelectAll).toHaveBeenCalled();
    await d.tap('Kim');
    expect(onToggle).toHaveBeenCalledWith('c');
    await d.input("Ravi's shares", '3');
    expect(onEntryChange).toHaveBeenCalledWith('b', '3');
    await d.unmount();

    const f = await mount(
      <SplitParticipants
        members={members}
        viewerId="pa"
        participants={['a', 'b']}
        onToggle={onToggle}
        splitKind={SplitKind.Percent}
        entries={{}}
        onEntryChange={onEntryChange}
        currency="INR"
        amount={9000n}
        lineAmount={() => 3000n}
        splitIssue={null}
        units={{ u1: { name: 'Sharmas', members: ['a', 'b'], weights: { b: 0.5 } } } as never}
        onToggleFamily={onToggleFamily}
      />,
    );
    expect(f.has('Sharmas')).toBe(true);
    expect(f.has(t.families.onTheirOwn)).toBe(true);
    expect(f.has('Ravi ½')).toBe(true);
    await f.tap('Sharmas');
    expect(onToggleFamily).toHaveBeenCalledWith(['a', 'b']);
    await f.input("Sharmas's percentage", '60');
    expect(onEntryChange).toHaveBeenCalledWith('u1', '60');
  });
});

describe('PayeeSheet', () => {
  it('suggests used payees, clears and finishes', async () => {
    const onChange = vi.fn();
    const onClose = vi.fn();
    const d = await mount(
      <PayeeSheet
        visible
        value="Cafe"
        usedBefore={['Cafe Coffee Day', 'Corner Shop', null]}
        onChange={onChange}
        onClose={onClose}
      />,
    );
    await d.input(t.expense.payee.label, 'Co');
    expect(d.has('Corner Shop')).toBe(true);
    await d.tap('Corner Shop', -1);
    expect(onChange).toHaveBeenLastCalledWith('Corner Shop');
    await d.tap(t.expense.payee.clear);
    expect(onChange).toHaveBeenLastCalledWith(null);
    await d.input(t.expense.payee.label, '  Bakery ');
    await d.tap(t.common.done);
    expect(onChange).toHaveBeenLastCalledWith('Bakery');
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('hidden sheet with nothing to clear', async () => {
    const d = await mount(
      <PayeeSheet
        visible={false}
        value={null}
        usedBefore={[]}
        onChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(d.has(t.expense.payee.clear)).toBe(false);
  });
});
