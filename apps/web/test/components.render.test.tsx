import { createElement, type ReactNode } from 'react';
import { prerender } from 'react-dom/static';
import { beforeAll, describe, expect, it } from 'vitest';

import { installWebMocks } from './support/webMocks';

let providers: (p: { children: ReactNode }) => ReactNode;
let components: Record<string, any>;
let icons: typeof import('lucide-react');

beforeAll(async () => {
  installWebMocks();
  const [{ Language }, { StringsProvider }, { SyncProvider }, { ThemeProvider }] =
    await Promise.all([
      import('../src/i18n'),
      import('../src/i18n-context'),
      import('../src/lib/sync'),
      import('../src/lib/theme'),
    ]);
  providers = ({ children }) => (
    <StringsProvider language={Language.En} locale="en-GB">
      <ThemeProvider>
        <SyncProvider>{children}</SyncProvider>
      </ThemeProvider>
    </StringsProvider>
  );
  const loaders = import.meta.glob('../src/components/*.tsx');
  const names = [
    'BudgetBar',
    'EmptyState',
    'PageHeader',
    'SegmentedTabs',
    'OverflowMenu',
    'SpendingCharts',
    'Dialog',
    'ImageViewer',
    'FamilyInvitePanel',
    'GroupFxSection',
    'CategoryBudgets',
    'TripBudgets',
    'ExpenseComments',
    'ExpenseReceipts',
    'ExpenseHistory',
    'GoogleIdentity',
    'PlanShare',
    'SettlementProofs',
    'CurrencyCombobox',
    'CommandPalette',
    'JoinFlow',
    'MePage',
    'Overview',
    'Shell',
    'ItemizeForm',
    'StatementImport',
    'SignIn',
    'ExpenseForm',
  ];
  components = Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await loaders[`../src/components/${name}.tsx`]?.()]),
    ),
  );
  icons = await import('lucide-react');
});

async function render(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(<>{providers({ children: node })}</>);
  return new Response(prelude).text();
}

describe('web components render their visible states', () => {
  it('shows a titled empty state and optional action', async () => {
    const html = await render(
      createElement(components.EmptyState.EmptyState, {
        Icon: icons.Users,
        title: 'No groups yet',
        body: 'Start with your people',
        action: { label: 'Create a group', href: '/groups/new' },
      }),
    );
    expect(html).toContain('No groups yet');
    expect(html).toContain('Start with your people');
    expect(html).toContain('Create a group');
  });

  it('shows page heading, subtitle, and action', async () => {
    const html = await render(
      createElement(components.PageHeader.PageHeader, {
        title: 'Your spending',
        sub: 'May 2026',
        actions: <button>Export</button>,
      }),
    );
    expect(html).toContain('Your spending');
    expect(html).toContain('May 2026');
    expect(html).toContain('Export');
  });

  it('renders selected tabs, badges, and destinations', async () => {
    const html = await render(
      createElement(components.SegmentedTabs.SegmentedTabs, {
        tabs: [
          { value: 'feed', label: 'Activity', badge: 3 },
          { value: 'people', label: 'People' },
        ],
        value: 'feed',
        label: 'Group views',
        onChange() {},
        links: [{ href: '/settings', label: 'Settings' }],
      }),
    );
    expect(html).toContain('Activity');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('>3</span>');
    expect(html).toContain('Settings');
  });

  it('renders an open dialog and confirmation actions', async () => {
    const html = await render(
      createElement(components.Dialog.ConfirmDialog, {
        open: true,
        title: 'Remove person?',
        message: 'Their activity stays visible.',
        confirmLabel: 'Remove',
        cancelLabel: 'Keep',
        danger: true,
        onConfirm() {},
        onCancel() {},
      }),
    );
    expect(html).toContain('Remove person?');
    expect(html).toContain('Their activity stays visible.');
    expect(html).toContain('Remove');
    expect(html).toContain('Keep');
  });

  it('renders capped category bars and their empty/admin state', async () => {
    const html = await render(
      createElement(components.BudgetBar.BudgetBar, {
        label: 'Food',
        badge: 'Only me',
        locale: 'en-GB',
        progress: {
          spentMinor: 7500n,
          capMinor: 10000n,
          remainingMinor: 2500n,
          currency: 'INR',
          ratio: 0.75,
          over: false,
        },
      }),
    );
    expect(html).toContain('Food');
    expect(html).toContain('Only me');
    expect(html).toContain('75%');
    const empty = await render(
      createElement(components.CategoryBudgets.CategoryBudgets, {
        rows: [],
        currency: 'INR',
        locale: 'en-GB',
        canSet: true,
        busy: true,
        onSet() {},
      }),
    );
    expect(empty).toContain('Food');
    expect(empty).toContain('disabled');
  });

  it('renders chart labels and formatted figures', async () => {
    const html = await render(
      createElement(components.SpendingCharts.BarList, {
        bars: [
          { key: 'food', label: 'Food', formatted: '₹1,250', value: 125000n, tint: 'food' },
          { key: 'travel', label: 'Travel', formatted: '₹500', value: 50000n },
        ],
      }),
    );
    expect(html).toContain('Food');
    expect(html).toContain('₹1,250');
    expect(html).toContain('Travel');
  });

  it('renders the family invitation panel empty state', async () => {
    const html = await render(
      createElement(components.FamilyInvitePanel.FamilyInvitePanel, {
        groupId: 'group-1',
        groupName: 'Coorg weekend',
      }),
    );
    expect(html).toContain('Invite a family member');
    expect(html).toContain('Their phone number');
  });

  it('renders an expense image with its accessible description', async () => {
    const html = await render(
      createElement(components.ImageViewer.ImageViewer, {
        url: 'https://example.test/receipt.jpg',
        alt: 'Dinner receipt',
        onClose() {},
      }),
    );
    expect(html).toContain('Dinner receipt');
    expect(html).toContain('receipt.jpg');
  });
});
