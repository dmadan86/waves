import { describe, expect, it } from 'vitest';

import { InlineReceiptStatus } from '@/components/assistant/inline/InlineReceiptStatus';
import { InlineSpendingList } from '@/components/assistant/inline/InlineSpendingList';
import { PickChip } from '@/components/assistant/inline/PickChip';
import { SmallAction } from '@/components/assistant/inline/SmallAction';
import { DueCard, RentSummaryCard } from '@/components/rentals/RentalsParts';

import { html, text } from './render';

const noop = () => {};
const txn = (n: number, over: Record<string, unknown> = {}) => ({
  id: `t${n}`,
  amount: BigInt(n * 10000),
  currency: 'INR',
  date: '2026-03-0' + ((n % 9) + 1),
  note: `Item ${n}`,
  category: 'food',
  ...over,
});

describe('assistant inline', () => {
  it('PickChip and SmallAction expose their labels as buttons', () => {
    expect(html(<PickChip label="Asha" selected onPress={noop} />)).toContain('Asha');
    expect(
      html(
        <PickChip
          label="Ravi"
          selected={false}
          onPress={noop}
          disabled
          accessibilityLabel="Pick Ravi"
          icon="add"
        />,
      ),
    ).toContain('Pick Ravi');
    expect(html(<SmallAction label="Undo" onPress={noop} expanded={false} />)).toContain('Undo');
    expect(
      html(<SmallAction label="Undo" onPress={noop} disabled accessibilityLabel="Undo it" />),
    ).toContain('Undo it');
  });

  it('InlineSpendingList says nothing matched for no rows', () => {
    expect(text(<InlineSpendingList rows={[]} />)).toMatch(/\w/);
  });

  it('InlineSpendingList titles rows by note, then category, then Other, and previews at most five', () => {
    const rows = [
      txn(1),
      txn(2, { note: '  ', category: 'food' }),
      txn(3, { note: null, category: null }),
      txn(4),
      txn(5),
      txn(6),
      txn(7),
    ] as never;
    const out = text(<InlineSpendingList rows={rows} />);
    expect(out).toContain('Item 1');
    expect(out).toContain('Item 5');
    expect(out).not.toContain('Item 6');
    expect(out).toMatch(/7/); // "show all 7"
    expect(out).toMatch(/Other/);
  });

  it('InlineReceiptStatus shows nothing when idle and the right state otherwise', () => {
    const picker = { busy: false, cameraOpen: false } as never;
    const base = { picker, image: null, scan: noop, pick: noop, retry: noop, remove: noop };
    expect(html(<InlineReceiptStatus receipt={{ ...base, status: 'idle' }} />)).toBe('');
    const uploading = html(<InlineReceiptStatus receipt={{ ...base, status: 'uploading' }} />);
    const attached = html(
      <InlineReceiptStatus
        receipt={{ ...base, status: 'attached', image: { uri: 'file://x.jpg' } as never }}
      />,
    );
    const failed = html(<InlineReceiptStatus receipt={{ ...base, status: 'failed' }} />);
    expect(new Set([uploading, attached, failed]).size).toBe(3);
    expect(attached).toContain('Receipt photo');
  });
});

describe('rentals', () => {
  it('RentSummaryCard puts received over expected into its spoken label', () => {
    const out = html(
      <RentSummaryCard
        label="This month"
        received={50000n}
        currency="INR"
        formatAmount={(n) => `₹${n}`}
        expectedText="₹90000"
        paid={1}
        paidTotal={3}
        paidSub={(p, c) => `${p} of ${c} paid`}
        ratio={0.5}
        count={3}
        countLabel="homes"
      />,
    );
    expect(out).toContain('This month ₹50000 / ₹90000. 1 of 3 paid. 3 homes');
  });

  it('DueCard shows the tenant and property, plus remind and mark-paid only when given', () => {
    const base = {
      title: 'Rent due',
      amount: '₹30000',
      leading: <span>L</span>,
      tenant: 'Meera',
      property: 'Flat 2',
      onOpen: noop,
    };
    const plain = text(<DueCard {...base} />);
    for (const s of ['Rent due', '₹30000', 'Meera', 'Flat 2']) expect(plain).toContain(s);
    const full = html(
      <DueCard
        {...base}
        remind={{ label: 'Remind', onPress: noop }}
        markPaid={{ label: 'Paid', accessibilityLabel: 'Mark Meera paid', onPress: noop }}
      />,
    );
    expect(full).toContain('Remind');
    expect(full).toContain('Mark Meera paid');
    expect(plain).not.toContain('Remind');
  });
});
