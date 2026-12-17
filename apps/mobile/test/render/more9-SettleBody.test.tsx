import { describe, expect, it } from 'vitest';
import { SettleItemRow } from '@/components/settle/SettleBody';
import { html, text } from './render';

describe('SettleBody item branches', () => {
  const flowRef = { current: {} } as never;
  it('shows error, busy and completed note states', () => {
    expect(
      text(
        <SettleItemRow
          item={{ kind: 'settle-error', text: 'Payment could not be saved' } as never}
          flowRef={flowRef}
        />,
      ),
    ).toContain('Payment could not be saved');
    expect(
      html(<SettleItemRow item={{ kind: 'settle-busy' } as never} flowRef={flowRef} />),
    ).not.toBe('');
    expect(
      text(
        <SettleItemRow
          item={{ kind: 'settle-note', text: 'All clear', done: true, card: true } as never}
          flowRef={flowRef}
        />,
      ),
    ).toContain('All clear');
  });
  it('shows sortable owed and filterable other-party headers', () => {
    const noops = { setSort: () => {}, setFilterOpen: () => {}, setFilterMember: () => {} };
    const owed = text(
      <SettleItemRow
        item={
          {
            kind: 'settle-head',
            section: 'owed',
            title: 'To collect',
            subtitle: '2 people',
            sort: 'amount',
            ...noops,
            filterLabel: '',
            filterOpen: false,
            chips: [],
          } as never
        }
        flowRef={flowRef}
      />,
    );
    expect(owed).toContain('To collect');
    const others = text(
      <SettleItemRow
        item={
          {
            kind: 'settle-head',
            section: 'others',
            title: 'Other payments',
            sort: 'name',
            ...noops,
            filterLabel: 'Everyone',
            filterOpen: false,
            chips: [
              { id: null, label: 'Everyone', selected: true },
              { id: 'm1', label: 'Asha', selected: false },
            ],
          } as never
        }
        flowRef={flowRef}
      />,
    );
    expect(others).toContain('Everyone');
    expect(others).toContain('Asha');
  });
});
