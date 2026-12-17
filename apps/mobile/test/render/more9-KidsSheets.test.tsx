import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  GenerateSheet,
  TermSheet,
  PaySheet,
  PlanSheet,
  SetAsideSheet,
} from '@/components/kids/KidsSheets';
import { text } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: ReactNode }) => children,
  AmountField: ({ label }: { label: string }) => createElement('span', null, label),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }) }));

describe('KidsSheets existing and optional data', () => {
  it('renders an existing term with delete action and a set-aside form', () => {
    const term = text(
      <TermSheet
        initial={
          {
            id: 't1',
            name: 'Phone',
            dueDate: '2026-12-20',
            amount: 5000n,
            paidOn: null,
            txnId: null,
          } as never
        }
        currency="USD"
        onSave={async () => {}}
        onDelete={async () => {}}
        onClose={() => {}}
      />,
    );
    expect(term).toContain('Due date');
    expect(term).toMatch(/Delete term/i);
    expect(
      text(
        <SetAsideSheet
          currency="USD"
          suggested={1200n}
          onSave={async () => {}}
          onClose={() => {}}
        />,
      ),
    ).toMatch(/save|set aside/i);
    expect(
      text(
        <PaySheet
          title="School fees"
          currency="USD"
          initialAmount={2500n}
          onSave={async () => {}}
          onClose={() => {}}
        />,
      ),
    ).toContain('Paid on');
    const plan = text(
      <PlanSheet
        item={
          {
            id: 'i1',
            name: 'Phone',
            terms: [
              { id: 't1', name: 'First term', dueDate: '2026-12-20', amount: 5000n, paidOn: null },
              { id: 't2', name: 'Second term', dueDate: '2027-01-20', amount: 6000n, paidOn: null },
            ],
            plan: null,
          } as never
        }
        itemLabel="Phone"
        currency="USD"
        onSave={async () => {}}
        onClose={() => {}}
      />,
    );
    expect(plan).toContain('First term');
    const generated = text(
      <GenerateSheet currency="USD" room={4} onSave={async () => {}} onClose={() => {}} />,
    );
    expect(generated.toLowerCase()).toContain('first due date');
  });
});
