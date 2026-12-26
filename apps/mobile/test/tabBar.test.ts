import { describe, expect, it } from 'vitest';

import {
  isPersonalMode,
  isTabRoot,
  isPersonalRoot,
  personalActiveKey,
  personalRouteForSelection,
  resolveFab,
  resolveTabBar,
  showFab,
  COMPANY_FAB_ENABLED,
  tabBarRouteForSelection,
} from '../src/lib/tabBar';

it('hides the company FAB on every company screen while it is switched off, not Personal', () => {
  expect(COMPANY_FAB_ENABLED).toBe(false);
  for (const s of ['company-team', 'company-vendors', 'company-clients', 'company-people'])
    expect(showFab(['group', '[id]', s], true)).toBe(false);
  expect(showFab(['personal', 'transactions'], false)).toBe(true);
});

it('Groups is a (tabs) screen: active, and a root only at its own segment', () => {
  expect(resolveTabBar(['(tabs)', 'groups']).activeKey).toBe('groups');
  expect(isTabRoot(['(tabs)', 'groups'], 'groups')).toBe(true);
  expect(isTabRoot(['(tabs)', 'index'], 'groups')).toBe(false);
});

describe('tabBarRouteForSelection', () => {
  it('does not navigate when the selected tab is already active', () => {
    expect(tabBarRouteForSelection('index', 'index')).toBeNull();
    expect(tabBarRouteForSelection('groups', 'groups')).toBeNull();
    expect(tabBarRouteForSelection('captures', 'captures')).toBeNull();
    expect(tabBarRouteForSelection('friends', 'friends')).toBeNull();
  });

  it('maps inactive tab selections to their routes', () => {
    expect(tabBarRouteForSelection('groups', 'index')).toBe('/');
    expect(tabBarRouteForSelection('index', 'groups')).toBe('/groups');
    expect(tabBarRouteForSelection('index', 'captures')).toBe('/captures');
    expect(tabBarRouteForSelection('index', 'friends')).toBe('/friends');
  });
});

describe('resolveTabBar', () => {
  it('hides on the Ask Waves chat, whose composer replaces it', () => {
    expect(resolveTabBar(['personal', 'ask'])).toEqual({ hidden: true, activeKey: '' });
  });

  it('draws no bar at all for someone signed out, whatever the route', () => {
    expect(resolveTabBar(['(tabs)', 'index'], true)).toEqual({ hidden: true, activeKey: '' });
  });

  it('lights the current tab inside the tabs group', () => {
    expect(resolveTabBar(['(tabs)', 'index'])).toEqual({ hidden: false, activeKey: 'index' });
    expect(resolveTabBar(['(tabs)', 'friends'])).toEqual({ hidden: false, activeKey: 'friends' });
    // `captures` (the "Review" tab) replaced `activity` in the bar — its file
    // moved into `(tabs)/captures.tsx`, so a person on it now shows the same
    // shape as any other tab: `(tabs)` as the root segment, the tab's own file
    // name as the leaf.
    expect(resolveTabBar(['(tabs)', 'captures'])).toEqual({
      hidden: false,
      activeKey: 'captures',
    });
    expect(resolveTabBar(['(tabs)', 'me'])).toEqual({ hidden: false, activeKey: 'me' });
  });

  it('defaults to home when the tabs group has no leaf yet', () => {
    expect(resolveTabBar(['(tabs)'])).toEqual({ hidden: false, activeKey: 'index' });
  });

  it('shows the bar with nothing current deeper in the app', () => {
    expect(resolveTabBar(['group', '[id]'])).toEqual({ hidden: false, activeKey: 'groups' });
    expect(resolveTabBar(['settings', 'notifications'])).toEqual({ hidden: false, activeKey: '' });
  });

  it('does not light the removed account tab even when on it', () => {
    // Settings still exists and is reached from the header avatar, but it is no
    // longer a bar destination — and no longer inside the tab group either, so
    // it pushes like any other screen. The bar stays, with nothing lit.
    const state = resolveTabBar(['profile']);
    expect(state.hidden).toBe(false);
    expect(['index', 'groups', 'captures', 'friends']).not.toContain(state.activeKey);
  });

  it('lights Home on Activity and group subroutes', () => {
    expect(resolveTabBar(['activity']).activeKey).toBe('index');
    expect(resolveTabBar(['group', '[id]', 'members']).activeKey).toBe('groups');
  });

  it('hides on the full-screen camera and the signed-out screens', () => {
    expect(resolveTabBar(['capture']).hidden).toBe(true);
    expect(resolveTabBar(['welcome']).hidden).toBe(true);
    expect(resolveTabBar(['sign-in']).hidden).toBe(true);
    expect(resolveTabBar(['sign-up']).hidden).toBe(true);
    expect(resolveTabBar(['phone']).hidden).toBe(true);
    expect(resolveTabBar(['verify-email']).hidden).toBe(true);
    expect(resolveTabBar(['join']).hidden).toBe(true);
    expect(resolveTabBar(['language']).hidden).toBe(true);
    expect(resolveTabBar(['new-group']).hidden).toBe(true);
    expect(resolveTabBar(['friends', 'contacts']).hidden).toBe(true);
    expect(resolveTabBar(['add-from-another-group']).hidden).toBe(true);
    expect(resolveTabBar(['paywall']).hidden).toBe(true);
  });

  it('hides on the rise-from-bottom modals nested under a group', () => {
    expect(resolveTabBar(['group', '[id]', 'add-expense']).hidden).toBe(true);
    expect(resolveTabBar(['group', '[id]', 'settle']).hidden).toBe(true);
    expect(resolveTabBar(['group', '[id]', 'invite']).hidden).toBe(true);
    expect(resolveTabBar(['group', '[id]', 'itemize']).hidden).toBe(true);
  });

  it('keeps the bar on non-modal group sub-screens', () => {
    expect(resolveTabBar(['group', '[id]', 'members']).hidden).toBe(false);
    expect(resolveTabBar(['group', '[id]', 'settings']).hidden).toBe(false);
  });

  it('treats an empty segment list as the resting home state', () => {
    expect(resolveTabBar([])).toEqual({ hidden: false, activeKey: '' });
  });
});

describe('contact pickers', () => {
  it('hides the bar on both the group-form picker and the Friends picker', () => {
    expect(resolveTabBar(['contact-picker']).hidden).toBe(true);
    expect(resolveTabBar(['friends', 'contacts']).hidden).toBe(true);
  });
});

describe('personal mode', () => {
  it('is on for the Personal tab and personal screens only', () => {
    expect(isPersonalMode(['(tabs)', 'me'])).toBe(true);
    expect(isPersonalMode(['personal', 'transactions'])).toBe(true);
    expect(isPersonalMode(['(tabs)', 'index'])).toBe(false);
    expect(isPersonalMode(['group', '[id]'])).toBe(false);
    // Statement import keeps Review's bar when Review opened it, Personal's otherwise.
    expect(isPersonalMode(['captures', 'statement'])).toBe(true);
    expect(isPersonalMode(['captures', 'statement'], undefined, 'review')).toBe(false);
  });

  it('names the current personal destination', () => {
    expect(personalActiveKey(['(tabs)', 'me'])).toBe('home');
    expect(personalActiveKey(['personal', 'transactions'])).toBe('transactions');
    expect(personalActiveKey(['personal', 'spending'])).toBe('reports');
    expect(personalActiveKey(['personal', 'recurring'])).toBe('planning');
    expect(personalActiveKey(['personal', 'budgets'])).toBe('planning');
    expect(personalActiveKey(['personal', 'calendar'])).toBe('planning');
    expect(personalActiveKey(['personal', 'accounts'])).toBe('accounts');
    expect(personalActiveKey(['personal', 'upcoming'])).toBe('planning');
  });

  it('routes the five bar taps', () => {
    expect(personalRouteForSelection('home', 'reports')).toBe('/personal/spending');
    expect(personalRouteForSelection('home', 'planning')).toBe('/personal/recurring');
    expect(personalRouteForSelection('home', 'transactions')).toBe('/personal/transactions');
    expect(personalRouteForSelection('home', 'accounts')).toBe('/personal/accounts');
    expect(personalRouteForSelection('reports', 'home')).toBe('/me');
    expect(personalRouteForSelection('home', 'home')).toBeNull();
    expect(personalRouteForSelection('planning', 'planning', false)).toBe('/personal/recurring');
  });

  it('knows each destination root', () => {
    expect(isPersonalRoot(['(tabs)', 'me'], 'home')).toBe(true);
    expect(isPersonalRoot(['personal', 'recurring'], 'planning')).toBe(true);
    expect(isPersonalRoot(['personal', 'budgets'], 'planning')).toBe(false);
  });
});

it.each(['transactions', 'recurring', 'spending', 'budgets', 'loans', 'entry', 'source'])(
  'uses Personal mode for personal/%s',
  (screen) => {
    expect(isPersonalMode(['personal', screen])).toBe(true);
  },
);
it.each(['investments', 'rentals'])('uses Personal mode for %s', (route) => {
  expect(isPersonalMode([route])).toBe(true);
});
it.each([['captures', 'statement']])(
  'keeps %s/%s in Personal without highlighting a tab',
  (root, screen) => {
    expect(isPersonalMode([root, screen])).toBe(true);
    expect(personalActiveKey([root, screen])).toBe('');
  },
);
it('keeps categories in the space it was opened from', () => {
  expect(isPersonalMode(['settings', 'categories'])).toBe(false);
  expect(isPersonalMode(['settings', 'categories'], 'personal')).toBe(true);
});
it('keeps profile and other settings outside Personal', () => {
  expect(isPersonalMode(['profile'])).toBe(false);
  expect(isPersonalMode(['settings', 'account'])).toBe(false);
  expect(personalActiveKey(['settings', 'transactions'])).toBe('');
  expect(personalActiveKey(['settings', 'backup'], 'personal')).toBe('');
});
it.each([
  ['budgets', 'planning'],
  ['loans', 'planning'],
  ['calendar', 'planning'],
  ['entry', 'transactions'],
  ['source', 'planning'],
])('highlights %s as %s', (screen, key) => {
  expect(personalActiveKey(['personal', screen, 'id'])).toBe(key);
});
it.each([
  ['personal', 'entry'],
  ['captures', 'paste'],
  ['captures', 'statement'],
  ['settings', 'categories'],
])('hides the FAB on %s/%s forms', (root, screen) => {
  expect(resolveFab([root, screen])).toBe(false);
});
it('hides the entry bar and keeps the FAB on Personal destinations', () => {
  expect(resolveTabBar(['personal', 'entry']).hidden).toBe(true);
  for (const screen of ['transactions', 'recurring', 'spending', 'budgets'])
    expect(resolveFab(['personal', screen])).toBe(true);
});

describe('personal mode: linked features', () => {
  it('investments and rentals use the personal bar', () => {
    expect(isPersonalMode(['investments'])).toBe(true);
    expect(isPersonalMode(['rentals'])).toBe(true);
    expect(isPersonalMode(['investments', '[id]'])).toBe(true);
    expect(isPersonalMode(['rentals', 'new'])).toBe(true);
  });

  it('they highlight no personal destination of their own', () => {
    expect(personalActiveKey(['investments'])).toBe('');
    expect(personalActiveKey(['rentals'])).toBe('');
  });

  it('look-alike roots stay out of personal mode', () => {
    expect(isPersonalMode(['investment'])).toBe(false);
    expect(isPersonalMode(['rental'])).toBe(false);
    expect(isPersonalMode([])).toBe(false);
  });

  it('Me settings keep the Personal tab bar', () => {
    expect(isPersonalMode(['captures', 'statement'])).toBe(true);
    expect(isPersonalMode(['captures', 'paste'])).toBe(false);
    expect(isPersonalMode(['settings', 'categories'], 'personal')).toBe(true);
    // Opened from Me: stays in Personal. Opened from Groups: stays in Groups.
    for (const page of ['backup', 'scene', 'lock']) {
      expect(isPersonalMode(['settings', page], 'personal')).toBe(true);
      expect(isPersonalMode(['settings', page])).toBe(false);
    }
    expect(isPersonalMode(['settings', 'account'])).toBe(false);
  });
});

it('All actions opened with ?space=personal keeps the Personal bar and highlights no tab', () => {
  expect(isPersonalMode(['actions'], 'personal')).toBe(true);
  expect(isPersonalMode(['actions'])).toBe(false);
  expect(personalActiveKey(['actions'], 'personal')).toBe('');
});
