/**
 * Source-pinned: the activity feed opened from a group's hero (`?group=`) must
 * read as that group's own feed, not the global one.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../src/app/activity.tsx'), 'utf8');

describe('activity screen scoped to one group', () => {
  it('forces white ink with a text shadow and titles the screen with the group', () => {
    expect(src).toContain("const heroInk = '#FFFFFF';");
    expect(src).toContain('...HERO_TEXT_SHADOW');
    expect(src).toContain('colors={scrimColorsFor(hero)}');
    expect(src).toMatch(/<GroupMark emoji=\{shownGroup\.cover_emoji\}/);
    expect(src).toContain('{shownGroup.name}');
    expect(src).toContain('shownGroup ? t.activity : t.activityScreen.subtitle');
  });

  it('tags rows with the description or category instead of the group kind when scoped', () => {
    expect(src).toContain('scoped: !!onlyGroup');
    expect(src).toMatch(
      /tag(: RowView\['tag'\] =)? ctx\.scoped\s*\?\s*scopedTag\(description, category\)/,
    );
  });

  it('leaves the group name off the sub-line of a group-scoped feed', () => {
    expect(src).toContain('showGroup: !ctx.scoped');
  });

  it('has no start-a-group call to action in a scoped empty state', () => {
    // Scoped, the add buttons show and "start a group" never does.
    expect(src).toContain('onlyGroup || hasGroups ?');
  });

  it('adds into the scoped group, typed or spoken', () => {
    expect(src).toContain('router.push(`/group/${onlyGroup}/add-expense`)');
    expect(src).toContain("{ pathname: '/voice', params: { group: onlyGroup } }");
  });
});

it('keeps the group name in every row meta line', () => {
  expect(src).toContain('groupName: g?.name?.trim() || null');
});
