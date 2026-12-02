import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  barMove,
  householdBackRoute,
  householdBarRoute,
  isHouseholdHome,
  isHouseholdMode,
} from '@/lib/householdTab';
import {
  companyActiveKey,
  companyBackRoute,
  companyBarActiveKey,
  companyBarRoute,
  isCompanyMode,
} from '@/lib/companyTab';
import { coldStartPlan, companyTabTarget, spaceMove, type Space } from '@/lib/spaces';
import { switcherRows } from '@/lib/topSwitcher';
import {
  isNestedPersonal,
  isPersonalMode,
  personalActiveKey,
  personalBackRoute,
  personalBarAction,
  resolveTabBar,
  tabBarRouteForSelection,
} from '@/lib/tabBar';

/**
 * Every ordered pair of spaces x every entry point, driven through the real routing functions
 * against a small model of expo-router's stack: push appends, navigate / dismissTo pop to an
 * existing route or push, replace swaps the top, back pops or runs the bar's own override.
 */

const COMPANIES = ['A', 'B', 'C'];
const FAMILY = 'F';
const COUPLE = 'K';
const GROUPS: Record<string, { type: string }> = {
  A: { type: 'company' },
  B: { type: 'company' },
  C: { type: 'company' },
  F: { type: 'home' },
  K: { type: 'couple' },
  G: { type: 'group' },
};
const SPACES: Space[] = ['personal', 'money', FAMILY, COUPLE, ...COMPANIES];
const label = (s: Space): string =>
  s === 'personal' ? 'people' : s === 'money' ? 'personal' : `${GROUPS[s]?.type}:${s}`;

interface Entry {
  segments: string[];
  id: string | null;
  q: Record<string, string>;
  name: string;
}

function parse(href: string): Entry {
  const [path = '', query = ''] = href.split('?');
  const q = Object.fromEntries(new URLSearchParams(query));
  const parts = path.split('/').filter(Boolean);
  let segments: string[];
  let id: string | null = null;
  if (parts.length === 0) segments = ['(tabs)'];
  else if (parts.length === 1 && ['me', 'friends', 'captures'].includes(parts[0]!))
    segments = ['(tabs)', parts[0]!];
  else if (parts[0] === 'group') {
    id = parts[1] ?? null;
    segments = ['group', '[id]', ...parts.slice(2)];
  } else segments = parts;
  return { segments, id, q, name: segments[0] === '(tabs)' ? '(tabs)' : segments.join('/') };
}

const roleIn = (id: string | null): string | null =>
  id && COMPANIES.includes(id) ? 'admin' : null;

class Stack {
  entries: Entry[];
  exited = false;
  constructor(start: string[]) {
    this.entries = start.map(parse);
  }
  get top(): Entry {
    return this.entries[this.entries.length - 1]!;
  }
  /**
   * expo-router's StackRouter: routes match by screen name (group/[id] is one name for every
   * group). navigate: same name on top updates in place, else pops to an earlier match, else
   * pushes. dismissTo: the same, but with no match it REPLACES the top.
   */
  run(how: string, href: string): void {
    const e = parse(href);
    const top = this.entries.length - 1;
    if (how === 'push') return void this.entries.push(e);
    if (how === 'replace') return void (this.entries[top] = e);
    const at = this.entries.map((x) => x.name).lastIndexOf(e.name);
    if (at < 0) {
      if (how === 'dismissTo') this.entries[top] = e;
      else this.entries.push(e);
    } else {
      this.entries.splice(at);
      this.entries.push(e);
    }
  }
  /** The bar's own Back for the top screen (see AppTabBar), or null for a plain pop. */
  override(): (() => void) | null {
    const { segments: s, id, q } = this.top;
    if (isCompanyMode(s, id, COMPANIES, roleIn(id)) && id) {
      const back = companyBackRoute(s, id);
      if (back === null) return null;
      return () => (back === '/' ? this.run('dismissTo', '/') : this.run(barMove(s, back), back));
    }
    if (isHouseholdMode(s, id, id ? GROUPS[id] : undefined) && id) {
      const back = householdBackRoute(s, q, id);
      if (back !== null) return () => this.run(barMove(s, back), back);
      // The household Home: pop, or With-people Home when nothing is under it (AppTabBar).
      if (isHouseholdHome(s, q))
        return () => (this.entries.length > 1 ? this.entries.pop() : this.run('replace', '/'));
      return null;
    }
    if (isPersonalMode(s, q.space)) {
      const key = personalActiveKey(s, q.space);
      if (isNestedPersonal(s, q.returnTo)) return null;
      if (!['home', 'transactions', 'planning', 'reports', 'accounts'].includes(key)) return null;
      return () => {
        const to = personalBackRoute(key);
        this.run(personalBarAction(s, to) === 'dismissTo' ? 'dismissTo' : 'navigate', to);
      };
    }
    return null;
  }
  back(): void {
    const o = this.override();
    if (o) return o();
    if (this.entries.length <= 1) this.exited = true;
    else this.entries.pop();
  }
}

/** The space a screen is in, from its segments (what the header and bar show). */
function spaceOf(e: Entry): Space {
  if (e.segments[0] === 'group' && e.id && GROUPS[e.id]?.type !== 'group') return e.id;
  return isPersonalMode(e.segments, e.q.space) ? 'money' : 'personal';
}

function barOf(e: Entry): 'shared' | 'personal' | 'household' | 'company' | 'hidden' {
  if (resolveTabBar(e.segments).hidden) return 'hidden';
  if (isCompanyMode(e.segments, e.id, COMPANIES, roleIn(e.id))) return 'company';
  if (isHouseholdMode(e.segments, e.id, e.id ? GROUPS[e.id] : undefined)) return 'household';
  return isPersonalMode(e.segments, e.q.space) ? 'personal' : 'shared';
}
const EXPECT_BAR = (s: Space) =>
  s === 'personal'
    ? 'shared'
    : s === 'money'
      ? 'personal'
      : COMPANIES.includes(s)
        ? 'company'
        : 'household';

/** Walks Back until the app exits; returns each screen visited. */
function backChain(stack: Stack, limit = 12) {
  const seen: string[] = [];
  for (let i = 0; i < limit && !stack.exited; i++) {
    seen.push(
      `${spaceOf(stack.top)}|${stack.top.segments.join('/')}|${JSON.stringify(stack.top.q)}`,
    );
    stack.back();
  }
  return { seen, exited: stack.exited };
}

/** A stack where the viewer opened `from` via the switcher from With-people Home. */
function startedAt(from: Space): Stack {
  const stack = new Stack(['/']);
  if (from !== 'personal') {
    const m = spaceMove('personal', from, ['(tabs)']);
    stack.run(m.how, m.href);
  }
  return stack;
}

const pairs = SPACES.flatMap((from) =>
  SPACES.filter((to) => to !== from).map((to) => [from, to] as const),
);
const atHome = /^personal\|\(tabs\)\|\{\}$/;

describe('switcher ticks and reachability', () => {
  const rowIds: string[] = SPACES.map(String);
  it.each(SPACES)('on %s: exactly the current space is ticked and all are listed', (cur) => {
    const rows = switcherRows(
      rowIds.map((id) => ({ id, title: id })),
      cur,
    );
    expect(rows.filter((r) => r.active).map((r) => r.id)).toEqual([cur]);
    expect(rows.map((r) => r.id)).toEqual(rowIds);
  });
});

describe('switcher entry point: every ordered pair', () => {
  it.each(pairs)('%s -> %s', (from, to) => {
    const stack = startedAt(from);
    expect(spaceOf(stack.top)).toBe(from);
    const { href, how } = spaceMove(from, to, stack.top.segments);
    stack.run(how, href);
    expect(spaceOf(stack.top), `${label(from)} -> ${label(to)} lands in the target`).toBe(to);
    expect(barOf(stack.top)).toBe(EXPECT_BAR(to));
    // The stack holds each space once: switching never piles a second copy under the target.
    const spaces = stack.entries.map((e) => spaceOf(e));
    expect(spaces.filter((s) => s === to).length, `stack ${spaces.join(' > ')}`).toBe(1);
    // Back from the target: no loop, and the app only exits from With-people Home.
    const { seen, exited } = backChain(stack);
    expect(exited).toBe(true);
    expect(new Set(seen).size, `back loop: ${seen.join(' ; ')}`).toBe(seen.length);
    expect(seen[seen.length - 1]).toMatch(atHome);
  });

  it.each(pairs)('%s -> %s: first Back is With-people Home or the origin', (from, to) => {
    const stack = startedAt(from);
    const m = spaceMove(from, to, stack.top.segments);
    stack.run(m.how, m.href);
    stack.back();
    // With-people Home is the root: Back from it is the one legitimate exit.
    expect(stack.exited).toBe(to === 'personal');
    if (stack.exited) return;
    const now = spaceOf(stack.top);
    expect(
      ['personal', from].includes(now),
      `${label(from)} -> ${label(to)}: Back showed ${label(now)} (${stack.top.segments.join('/')})`,
    ).toBe(true);
  });
});

describe('bottom tab bar entry point', () => {
  it('With people: the Personal tab opens Personal; Back returns to Home', () => {
    const stack = new Stack(['/']);
    stack.run('navigate', tabBarRouteForSelection('index', 'me', true)!);
    expect(spaceOf(stack.top)).toBe('money');
    expect(barOf(stack.top)).toBe('personal');
    stack.back();
    expect(stack.top.segments).toEqual(['(tabs)']);
    expect(stack.top.q).toEqual({});
  });
  it.each([
    ['one company, none remembered', ['A'], null, '/group/A'],
    ['several companies, none remembered', COMPANIES, null, '/companies'],
    ['several companies, remembered B', COMPANIES, 'B', '/group/B'],
    ['remembered company was removed', ['A', 'B'], 'C', '/companies'],
  ])('Company tab: %s', (_n, ids, last, want) => {
    expect(companyTabTarget(ids, last)).toBe(want);
    const stack = new Stack(['/', '/groups']);
    stack.run('navigate', want);
    stack.back();
    if (want === '/companies') expect(stack.top.segments[0]).toBe('groups');
    else expect(stack.top.segments).toEqual(['(tabs)']);
  });
  it.each(COMPANIES)('company %s shows the company bar with Home current', (c) => {
    const e = parse(`/group/${c}`);
    expect(companyActiveKey(e.segments, c, COMPANIES)).toBe('company');
    expect(barOf(e)).toBe('company');
    expect(companyBarActiveKey(e.segments)).toBe('home');
  });
  it('a plain group keeps the shared bar', () => {
    expect(barOf(parse('/group/G'))).toBe('shared');
  });
  it.each(SPACES)('%s root: bar matches the space', (s) => {
    const m = spaceMove('personal', s, ['(tabs)']);
    expect(barOf(parse(m.href))).toBe(EXPECT_BAR(s));
  });
});

describe('hardware Back inside a space', () => {
  it.each(COMPANIES)('company %s: sub-tabs back to Overview, then Home, then exit', (c) => {
    const stack = new Stack(['/']);
    stack.run('push', `/group/${c}`);
    for (const tab of ['team', 'payments', 'vendors', 'clients', 'more']) {
      const href = companyBarRoute(c, tab);
      stack.run(barMove(stack.top.segments, href), href);
    }
    const { seen, exited } = backChain(stack);
    expect(exited).toBe(true);
    expect(seen.length).toBeLessThanOrEqual(3);
    expect(seen[seen.length - 1]).toMatch(atHome);
  });
  it.each([FAMILY, COUPLE])('household %s: tabs back to Home, Home back to Home', (g) => {
    const stack = new Stack(['/']);
    stack.run('push', `/group/${g}`);
    for (const tab of ['transactions', 'planning', 'reports', 'money']) {
      const href = householdBarRoute(g, tab);
      stack.run(barMove(stack.top.segments, href), href);
    }
    const { seen, exited } = backChain(stack);
    expect(exited).toBe(true);
    expect(seen[seen.length - 1]).toMatch(atHome);
  });
  it('Personal: a tab backs to Personal Home, Home back to With people', () => {
    const stack = new Stack(['/']);
    stack.run('push', '/me');
    stack.run(personalBarAction(stack.top.segments, '/personal/spending'), '/personal/spending');
    const { seen, exited } = backChain(stack);
    expect(exited).toBe(true);
    expect(seen[seen.length - 1]).toMatch(atHome);
  });
});

describe('deep link then Back', () => {
  const links = [
    '/me',
    '/personal/transactions',
    '/personal/spending',
    '/group/A',
    '/group/A/company-vendors',
    '/group/B/company-team',
    '/group/F',
    '/group/F?view=ledger&nav=tab',
    '/group/F/insights',
    '/group/K',
    '/group/K/money',
  ];
  it.each(links)('cold open on %s: Back reaches With-people Home before leaving', (href) => {
    const { seen, exited } = backChain(new Stack([href]));
    expect(exited).toBe(true);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen[seen.length - 1], seen.join(' ; ')).toMatch(atHome);
  });
});

describe('cold start resuming the last space', () => {
  it.each([
    [null, true, 'stay'],
    ['personal', true, 'stay'],
    ['A', false, 'wait'],
    ['A', true, 'A'],
    ['gone', true, 'personal'],
    [FAMILY, true, 'personal'], // only companies resume; a household falls back to Home
  ])('stored %s ready=%s -> %s', (stored, ready, want) => {
    expect(coldStartPlan(stored as string | null, ready as boolean, COMPANIES)).toBe(want);
  });
  it('the resumed company replaces Home, and Back still reaches Home', () => {
    const stack = new Stack(['/']);
    stack.run('replace', '/group/A?nav=launch');
    const { seen, exited } = backChain(stack);
    expect(exited).toBe(true);
    expect(seen[seen.length - 1]).toMatch(atHome);
  });
});

describe('the sheet routes every row through spaceMove', () => {
  it('Family and Couple rows use the same move as companies (no bare push)', () => {
    const sheet = readFileSync(join(__dirname, '../src/components/SpaceSwitcher.tsx'), 'utf8');
    expect(sheet).toMatch(/onPress=\{\(\) => go\(g\.id\)\}/);
    expect(sheet).not.toMatch(/router\.push\(`\/group\/\$\{g\.id\}`\)/);
  });
  it('the household Home falls back to With-people Home when nothing is under it', () => {
    const bar = readFileSync(join(__dirname, '../src/components/AppTabBar.tsx'), 'utf8');
    expect(bar).toMatch(/installTabBack\(householdHome \? backOrHome : null/);
  });
});
