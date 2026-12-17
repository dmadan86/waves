import { describe, expect, it } from 'vitest';

import { Checkbox } from '@/components/standard/Checkbox';
import { EmptyCard } from '@/components/standard/EmptyCard';
import { ListCard, ListItem, ListPill } from '@/components/standard/ListItem';
import { MonthSwitcher } from '@/components/standard/MonthSwitcher';
import { SectionHeader, SegmentedPills } from '@/components/standard/parts';
import { SheetHeader } from '@/components/standard/SheetHeader';
import { StakePill } from '@/components/standard/StakePill';
import { SummaryCard } from '@/components/standard/SummaryCard';

import { html, text } from './render';

const noop = () => {};

describe('standard components', () => {
  it('Checkbox draws the tick only when checked and is tappable with onPress', () => {
    expect(html(<Checkbox checked />)).toContain('data-icon="checkmark"');
    expect(html(<Checkbox checked={false} />)).not.toContain('checkmark');
    const tappable = html(
      <Checkbox checked={false} onPress={noop} accessibilityLabel="Pick Asha" />,
    );
    expect(tappable).toContain('Pick Asha');
  });

  it('EmptyCard shows title, helper and an action only when given', () => {
    const bare = text(<EmptyCard icon="wallet" title="No bills" />);
    expect(bare).toContain('No bills');
    const full = text(
      <EmptyCard
        icon="wallet"
        title="No bills"
        helper="Add one to start"
        action={{ label: 'Add bill', onPress: noop }}
      />,
    );
    expect(full).toContain('Add one to start');
    expect(full).toContain('Add bill');
    expect(bare).not.toContain('Add bill');
  });

  it('ListItem renders title, subtitle, amount, caption and a chevron', () => {
    const out = html(
      <ListItem
        title="Dinner"
        subtitle="with Ravi"
        amount="₹500"
        caption="you lent"
        chevron
        onPress={noop}
        divider
      />,
    );
    for (const s of ['Dinner', 'with Ravi', '₹500', 'you lent']) expect(out).toContain(s);
    expect(out).toContain('chevron');
  });

  it('ListItem is inert without onPress and honours accessibilityLabel', () => {
    const out = html(<ListItem title="Static" accessibilityLabel="Static row" disabled />);
    expect(out).toContain('Static row');
  });

  it('ListCard wraps children and ListPill labels its button', () => {
    expect(text(<ListCard>hello</ListCard>)).toBe('hello');
    expect(html(<ListPill label="Settle" onPress={noop} filled />)).toContain(
      'aria-label="Settle"',
    );
    expect(
      html(
        <ListPill label="Settle" accessibilityLabel="Settle with Ravi" onPress={noop} disabled />,
      ),
    ).toContain('Settle with Ravi');
  });

  it('MonthSwitcher shows the month and both arrow labels, in pill mode too', () => {
    const base = html(
      <MonthSwitcher
        label="March 2026"
        prevLabel="Previous"
        nextLabel="Next"
        onPrev={noop}
        onNext={noop}
        nextDisabled
      />,
    );
    expect(base).toContain('March 2026');
    expect(base).toContain('Previous');
    expect(base).toContain('Next');
    const pill = html(
      <MonthSwitcher
        label="May"
        prevLabel="P"
        nextLabel="N"
        onPrev={noop}
        onNext={noop}
        pill
        icon="calendar"
      />,
    );
    expect(pill).toContain('data-icon="calendar"');
  });

  it('SegmentedPills lists every option label', () => {
    const out = html(
      <SegmentedPills
        options={[
          { value: 'a', label: 'Week' },
          { value: 'b', label: 'Month' },
        ]}
        value="b"
        onChange={noop}
      />,
    );
    expect(out).toContain('Week');
    expect(out).toContain('Month');
  });

  it('SectionHeader prints its title', () => {
    expect(text(<SectionHeader title="Recent" />)).toContain('Recent');
  });

  it('SheetHeader shows the subtitle only when given', () => {
    expect(text(<SheetHeader icon="cash" title="Edit" />)).toBe('Edit');
    expect(text(<SheetHeader icon="cash" title="Edit" subtitle="Dinner" />)).toContain('Dinner');
  });

  it('StakePill prints its label', () => {
    expect(text(<StakePill label="you lent" />)).toBe('you lent');
  });

  it('SummaryCard shows each figure that is supplied', () => {
    const out = text(
      <SummaryCard
        title="May"
        subtitle="So far"
        money={{ label: 'In', value: '₹100' }}
        expense={{ label: 'Out', value: '₹40' }}
        net={{ label: 'Left', value: '₹60' }}
        headlineLabel="Total"
        headline="₹60"
        footnote="Updated today"
      />,
    );
    for (const s of ['May', 'So far', '₹100', '₹40', '₹60', 'Total', 'Updated today'])
      expect(out).toContain(s);
  });
});
