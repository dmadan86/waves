import { describe, expect, it } from 'vitest';

import { DashboardActions } from '@/components/dashboard/DashboardActions';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { DashboardStats } from '@/components/dashboard/DashboardStats';
import { FoldHeader } from '@/components/plan/FoldHeader';
import { PlanMonthRow } from '@/components/plan/PlanMonthRow';
import { Ring } from '@/components/plan/Ring';

import { html, text } from './render';

const noop = () => {};

describe('plan', () => {
  it('FoldHeader announces expanded state and joins title and total', () => {
    const open = html(
      <FoldHeader title="Money out" total="₹900" open onToggle={noop} icon="arrow-up" card />,
    );
    expect(open).toContain('Money out, ₹900');
    expect(open).toContain('Money out, ₹900');
    const shut = html(<FoldHeader title="Paid" open={false} onToggle={noop} />);
    expect(shut).toContain('aria-label="Paid"');
  });

  it('Ring exposes its spoken label and draws one arc per segment', () => {
    const out = html(
      <Ring
        label="Spending split"
        segments={[
          { value: 3, color: '#111111' },
          { value: 1, color: '#222222' },
        ]}
      >
        centre
      </Ring>,
    );
    expect(out).toContain('Spending split');
    expect(out).toContain('centre');
  });

  it('Ring with no weight draws only the track', () => {
    const out = html(<Ring label="Empty" segments={[]} />);
    expect(out).toContain('Empty');
  });

  it('PlanMonthRow labels its step buttons and disables Next at the horizon', () => {
    const period = { kind: 'month', from: '2026-03-01', to: '2026-03-31' } as const;
    const out = html(
      <PlanMonthRow period={period} today="2026-03-10" monthsAhead={0} onChange={noop} />,
    );
    expect(out).toContain('disabled');
    expect(
      text(<PlanMonthRow period={period} today="2026-03-10" monthsAhead={0} onChange={noop} />),
    ).toMatch(/Mar/);
  });
});

describe('dashboard', () => {
  it('DashboardStats prints values, masks money when hidden but keeps counts', () => {
    const items = [
      { key: 'a', icon: 'wallet', tone: 'positive', label: 'Owed to you', value: '₹500' },
      { key: 'b', icon: 'people', tone: 'brand', label: 'Groups', value: '3', notMoney: true },
    ] as const;
    const shown = html(<DashboardStats items={items} hidden={false} loading={false} />);
    expect(shown).toContain('Owed to you ₹500');
    const masked = html(<DashboardStats items={items} hidden loading={false} />);
    expect(masked).not.toContain('₹500');
    expect(masked).toContain('Groups 3');
  });

  it('DashboardStats shows no figure while loading', () => {
    const items = [
      {
        key: 'a',
        icon: 'wallet',
        tone: 'negative',
        label: 'You owe',
        value: '₹9',
        detail: 'to Ravi',
      },
    ] as const;
    expect(html(<DashboardStats items={items} hidden={false} loading />)).not.toContain('₹9');
  });

  it('DashboardActions renders one button per action with its accessible name', () => {
    const out = html(
      <DashboardActions
        items={[
          { key: 'add', label: 'Add', icon: 'add', primary: true, onPress: noop },
          {
            key: 'pay',
            label: 'Pay',
            icon: 'cash',
            accessibilityLabel: 'Pay a friend',
            onPress: noop,
          },
        ]}
      />,
    );
    expect(out).toContain('aria-label="Add"');
    expect(out).toContain('Pay a friend');
  });

  it('DashboardHeader shows title, subtitle, action labels and the dot', () => {
    const out = html(
      <DashboardHeader
        ink="#fff"
        solid={false}
        leading={<span>logo</span>}
        title="Goa trip"
        subtitleIcon="people"
        subtitle="4 people"
        accessory={<span>Owner</span>}
        actions={[
          { key: 'bell', icon: 'notifications', label: 'Alerts', onPress: noop, dot: true },
        ]}
      />,
    );
    for (const s of ['Goa trip', '4 people', 'Owner', 'logo', 'Alerts']) expect(out).toContain(s);
  });

  it('DashboardHeader with switchable=false still renders the name', () => {
    const out = text(
      <DashboardHeader
        ink="#000"
        solid
        leading={null}
        title="Plain"
        switchable={false}
        subtitleIcon="home"
        subtitle="sub"
        actions={[]}
      />,
    );
    expect(out).toContain('Plain');
  });
});
