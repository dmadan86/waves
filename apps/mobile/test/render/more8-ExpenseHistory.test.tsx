import { describe, expect, it } from 'vitest';
import { ExpenseHistory } from '@/components/ExpenseHistory';
import { useStrings } from '@/i18n';
import { html } from './render';

function History({
  versions,
  imageEvents = [],
}: {
  versions: React.ComponentProps<typeof ExpenseHistory>['versions'];
  imageEvents?: React.ComponentProps<typeof ExpenseHistory>['imageEvents'];
}) {
  const { t, locale } = useStrings();
  return (
    <ExpenseHistory
      versions={versions}
      imageEvents={imageEvents}
      nameOf={() => 'Asha'}
      myMemberId={null}
      groupName="Trip"
      t={t}
      locale={locale}
    />
  );
}

const created = {
  id: 'v1',
  version_no: 1,
  description: 'Train ticket',
  amount: '1250',
  currency: 'INR',
  created_at: '2026-12-16T10:00:00.000Z',
  author_member_id: 'm1',
  split_type: 'equal',
  category: 'travel',
  category_meta: null,
  expense_date: '2026-12-16',
  location: null,
  payers: [{ member_id: 'm1', amount: '1250' }],
  shares: [{ member_id: 'm1', amount: '1250' }],
  notes: null,
  payee: null,
  reimbursable: false,
  payment_method: null,
  occurred_at: null,
  receipt_id: null,
  is_deposit: false,
  balance_due_minor: null,
};

describe('ExpenseHistory', () => {
  it('renders an expense creation event with its amount and author', () => {
    const out = html(<History versions={[created] as never} />);
    expect(out).toContain('Train ticket');
    expect(out).toContain('Asha');
    expect(out).toContain('₹12.50');
  });

  it('includes a private receipt event in an image-only history', () => {
    const out = html(
      <History
        versions={[]}
        imageEvents={[
          {
            id: 'img1',
            expenseId: 'e1',
            groupId: 'g1',
            actorMemberId: 'm1',
            kind: 'attachment',
            action: 'added',
            visibility: 'parties',
            createdAt: '2026-12-16T10:30:00.000Z',
          },
        ]}
      />,
    );
    expect(out).toContain('Asha');
    expect(out).toContain('Private');
  });

  it('labels fields changed between two saved versions', () => {
    const edited = {
      ...created,
      id: 'v2',
      version_no: 2,
      description: 'Taxi',
      amount: '800',
      created_at: '2026-12-17T10:00:00.000Z',
    };
    const out = html(<History versions={[edited, created] as never} />);
    expect(out).toContain('Taxi');
    expect(out).toContain('Train ticket');
  });
});
