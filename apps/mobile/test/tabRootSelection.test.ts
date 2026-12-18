import { describe, expect, it } from 'vitest';
import {
  isPersonalRoot,
  isTabRoot,
  tabBarRouteForSelection,
  personalRouteForSelection,
} from '../src/lib/tabBar';

describe('tab root selection', () => {
  it.each([['group', '[id]'], ['activity']])('returns Home from %j', (...segments) => {
    expect(tabBarRouteForSelection('index', 'index', isTabRoot(segments, 'index'))).toBe('/');
  });

  it.each(['index', 'friends', 'captures'])('suppresses %s only at its root', (key) => {
    expect(tabBarRouteForSelection(key, key, isTabRoot(['(tabs)', key], key))).toBeNull();
    expect(
      tabBarRouteForSelection(key, key, isTabRoot(['(tabs)', key, 'detail'], key)),
    ).not.toBeNull();
  });

  it('routes Friends from Home and suppresses it only at its root', () => {
    expect(tabBarRouteForSelection('index', 'friends')).toBe('/friends');
    expect(isTabRoot(['(tabs)', 'friends'], 'friends')).toBe(true);
    expect(isTabRoot(['(tabs)', 'friends', 'detail'], 'friends')).toBe(false);
  });

  it('returns nested Personal screens to their owning destination', () => {
    expect(
      personalRouteForSelection(
        'transactions',
        'transactions',
        isTabRoot(['personal', 'entry', '[id]'], 'transactions'),
      ),
    ).toBe('/personal/transactions');
    expect(
      personalRouteForSelection(
        'planning',
        'planning',
        isPersonalRoot(['personal', 'budgets'], 'planning'),
      ),
    ).toBe('/personal/recurring');
    expect(
      personalRouteForSelection(
        'transactions',
        'transactions',
        isTabRoot(['personal', 'transactions'], 'transactions'),
      ),
    ).toBeNull();
    expect(isTabRoot(['(tabs)'], 'index')).toBe(true);
  });
});
