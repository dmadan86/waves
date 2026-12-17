import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: any) => createElement('a', { href, ...props }, children),
}));
vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/users'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('server-only', () => ({}));
vi.mock('echarts-for-react/lib/core', () => ({
  default: (p: any) => createElement('pre', { 'data-testid': 'chart' }, JSON.stringify(p.option)),
}));
vi.mock('@/lib/data', async (orig) => ({ ...(await orig<object>()), schemaMissing: () => false }));

import { Bars } from '../src/components/Bars';
import { ShareBar } from '../src/components/ShareBar';
import { Shell } from '../src/components/Shell';
import { Sidebar, locate } from '../src/components/Sidebar';
import { TestSwitch, showTest } from '../src/components/TestSwitch';
import {
  Badge,
  Card,
  Empty,
  Field,
  Lede,
  Outcome,
  PageHeader,
  TableScroll,
} from '../src/components/ui';
import { DonutChart } from '../src/components/charts/DonutChart';
import { AreaTrend } from '../src/components/charts/AreaTrend';
import { NotifTrend } from '../src/components/charts/NotifTrend';
import { AskCostTrend } from '../src/components/charts/AskCostTrend';
import { VoiceTrend } from '../src/components/charts/VoiceTrend';
import { usePathname } from 'next/navigation';

const markup = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('admin components', () => {
  it('renders the full shared UI vocabulary with content', () => {
    const html = markup(
      createElement(
        'main',
        null,
        createElement(PageHeader, { eyebrow: 'People', title: 'Directory' }),
        createElement(Lede, null, 'Visible description'),
        createElement(
          Card,
          { title: 'Active users' },
          createElement(Badge, { tone: 'ok' }, 'Healthy'),
        ),
        createElement(Outcome, { done: 'Saved 42 users' }),
        createElement(Field, { label: 'Search', name: 'q' }),
        createElement(Empty, null, 'No rows'),
        createElement(
          TableScroll,
          null,
          createElement(
            'table',
            null,
            createElement(
              'tbody',
              null,
              createElement('tr', null, createElement('td', null, 'A row')),
            ),
          ),
        ),
      ),
    );
    for (const text of [
      'Directory',
      'Visible description',
      'Active users',
      'Healthy',
      'Saved 42 users',
      'Search',
      'No rows',
      'A row',
    ])
      expect(html).toContain(text);
  });

  it('renders shell, active sidebar navigation, and test switch paths', () => {
    expect(markup(createElement(Shell, null, createElement('p', null, 'Page body')))).toContain(
      'Page body',
    );
    const nav = markup(createElement(Sidebar, { collapsed: false, onToggle: vi.fn() } as any));
    expect(nav).toContain('Users');
    expect(nav).toContain('aria-current="page"');
    expect(locate('/users/123')).toBeTruthy();
    expect(
      markup(createElement(TestSwitch, { path: '/users', show: false, query: { name: 'A B' } })),
    ).toContain('/users?name=A+B&amp;test=show');
    expect(showTest('show')).toBe(true);
    expect(showTest('hide')).toBe(false);
  });

  it('keeps the login shell bare and resolves nested/unknown sidebar paths', () => {
    expect(locate('/users/123')).toBeTruthy();
    expect(locate('/not-a-real-page')).toBeTruthy();
    vi.mocked(usePathname).mockReturnValue('/login');
    expect(markup(createElement(Shell, null, createElement('p', null, 'Login card')))).toContain(
      'Login card',
    );
    vi.mocked(usePathname).mockReturnValue('/users');
  });

  it('renders bars, share bars and chart summaries for populated series', () => {
    const bars = markup(
      createElement(Bars, {
        rows: [
          { day: '2026-12-01', value: 0 },
          { day: '2026-12-02', value: 5 },
        ],
        label: 'Signups',
        href: (d) => `/users?day=${d}`,
        selected: '2026-12-02',
      }),
    );
    expect(bars).toContain('2026-12-02: 5');
    expect(bars).toContain('aria-current="date"');
    expect(markup(createElement(ShareBar, { pct: 125 }))).toContain('100%');
    expect(
      markup(
        createElement(DonutChart, {
          slices: [
            { name: 'Android', value: 12 },
            { name: 'iOS', value: 8 },
          ],
          centerLabel: 'Installs',
        }),
      ),
    ).toContain('Android');
    expect(
      markup(
        createElement(AreaTrend, {
          days: [{ day: '2026-12-01', newProfiles: 3, newExpenses: 4, active: 9 }],
        }),
      ),
    ).toContain('People');
    expect(
      markup(
        createElement(NotifTrend, {
          points: [{ day: '2026-12-01', delivered: 3, failed: 1, noToken: 2 }],
        }),
      ),
    ).toContain('3 delivered');
    expect(
      markup(
        createElement(AskCostTrend, {
          points: [{ day: '2026-12-01', cost: 1.25, aiPct: 50 }],
          currency: 'USD',
        }),
      ),
    ).toContain('1.25');
    expect(
      markup(
        createElement(VoiceTrend, {
          points: [{ day: '2026-12-01', clips: 4, people: 2, expenses: 1 }],
        }),
      ),
    ).toContain('4 across 1 days');
  });
});
