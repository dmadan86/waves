/**
 * Source-pinned: the activity feed opened from a group's hero (`?group=`) must
 * read as that group's own feed, not the global one.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../src/app/activity.tsx'), 'utf8');

describe('activity screen scoped to one group', () => {
  it('titles the plain header with the group and its mark', () => {
    expect(src).toContain('<PlainHeader');
    expect(src).toMatch(/<GroupMark emoji=\{shownGroup\.cover_emoji\}/);
    expect(src).toContain('title={shownGroup?.name || t.activity}');
    expect(src).toContain('shownGroup ? t.activity : t.activityScreen.subtitle');
  });

  it('draws from theme tokens only: no hex colour literals', () => {
    expect(src.match(/['"]#[0-9a-fA-F]{3,8}['"]/g) ?? []).toEqual([]);
  });

  it('keeps the feed a FlashList with the group ledger settings', () => {
    expect(src).toMatch(/<FlashList/);
    expect(src).toMatch(/drawDistance=\{1500\}/);
    expect(src).toMatch(/getItemType=/);
    expect(src).toMatch(/keyExtractor=\{\(item\) => item\.key\}/);
    expect(src).toContain('maintainVisibleContentPosition={{ disabled: true }}');
  });

  it('counts each day from the same section its rows come from', () => {
    expect(src).toContain('feedDays(visibleEntries, kindFilter)');
    expect(src).toContain('plural(locale, section.entries.length, t.activityFeed.dayCount)');
  });

  it('tags rows with the description or category instead of the group kind when scoped', () => {
    expect(src).toContain('scoped: !!onlyGroup');
    expect(src).toMatch(/const tag[^=]*= ctx\.scoped\s*\?\s*scopedTag\(description, category\)/);
  });

  it('leaves the group name off the sub-line of a group-scoped feed', () => {
    expect(src).toContain('const showGroup = !ctx.scoped;');
    expect(src).toContain('if (groupName && showGroup) pieces.push(groupName);');
  });

  it('is view-only: no undo, restore or add actions in the feed', () => {
    for (const bit of [
      'useUndoResplit',
      'useRestoreExpense',
      'RestoreButton',
      "'/new-group'",
      '/add-expense',
      "'/capture'",
    ])
      expect(src).not.toContain(bit);
  });
});

it('keeps the group name in every row meta line', () => {
  expect(src).toContain('const groupName = g?.name?.trim() || null;');
});
