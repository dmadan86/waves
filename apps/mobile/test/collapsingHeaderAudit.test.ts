/**
 * Every pushed screen with a back header behaves one way: its title sits large at the top
 * of the scrolling body and folds into the header bar as the body scrolls (PlainHeader
 * `collapse` + LargeTitle + the scroll view's `ref={collapseRef}`), and the header bar,
 * which applies the status-bar inset itself, is never inside a Screen that adds it again.
 *
 * The lists below are the exceptions, each with its reason. PENDING lists screens still
 * to migrate: it only ever shrinks, and a screen that has been migrated must leave it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const APP = resolve(__dirname, '../src/app');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx$/.test(name) ? [full] : [];
  });
}

const all = files(APP).map((f) => ({
  path: relative(APP, f).replaceAll('\\', '/'),
  src: readFileSync(f, 'utf8'),
}));

/** A back header that draws HeaderBar, which pads the status bar itself. */
const BACK_HEADER = /<(PlainHeader|ScenicHeader|HeaderBar)\b/;
/** A vertical scrolling body the title could fold over. */
const SCROLLS =
  /<(ScrollView|Animated\.ScrollView|FlashList|FlatList|SectionList|KeyboardAwareScrollView|StatusScrollView|ReanimatedFlashList)\b/;

/** Pushed screens with a scrolling body that keep a fixed header, and why. */
const FIXED: Record<string, string> = {
  'activity.tsx':
    'Date and kind filters are pinned between the bar and the feed; a title in the list would land under the chips, and the empty feed shares the header',
  'add-from-another-group.tsx':
    'The only scroll is a short list inside a card, between a search field and a pinned button',
  'ask/results.tsx':
    'A fixed panel (total, search, two chip rows) sits between the bar and the list',
  'captures/sms/index.tsx':
    'A fixed panel (total card, search, kind tabs) sits between the bar and the list',
  'group/[id]/dependent/[dependentId].tsx':
    'A short single-card detail page: nothing long enough to fold a title over',
  'group/[id]/invite.tsx':
    'Laid out to fit one phone without scrolling; the scroll view is only a large-text fallback',
  'personal/ask.tsx': 'A chat that scrolls itself to the newest message',
  'personal/import-money-manager.tsx':
    'A step wizard: the title changes per step and each step has its own scroll body',
  'settle-up.tsx': 'The list (and the header inside it) lives in components/home/SettleGroupList',
  'timeline.tsx': 'The body is TimelineBody (another file) and switches between a list and a map',
  'voice.tsx': 'A capture stage over a backdrop; it scrolls only when its content overflows',
};

const SCENIC =
  'ScenicHeader inside the scroll body, with a pills row under the title and a photo variant on scenic group themes: needs the fold in ScenicHeader itself (next PR)';

/** Still to migrate (only ever shrinks). */
const PENDING: Record<string, string> = {
  'companies.tsx': SCENIC,
  'group/[id]/company-calendar.tsx': SCENIC,
  'group/[id]/company-details.tsx': SCENIC,
  'group/[id]/company-entry-view.tsx': SCENIC,
  'group/[id]/company-entry.tsx': SCENIC,
  'group/[id]/company-import.tsx': SCENIC,
  'group/[id]/company-statement.tsx': SCENIC,
  'group/[id]/company-vendor-add.tsx': SCENIC,
  'group/[id]/families.tsx': SCENIC,
  'group/[id]/insights.tsx': SCENIC,
  'group/[id]/month.tsx': SCENIC,
};

function folds(src: string): boolean {
  // The photo-hero screens fold through CollapsingHeader, the same maths.
  if (/<CollapsingHeader\b/.test(src)) return true;
  return (
    /collapse=\{collapse\}/.test(src) &&
    /<LargeTitle\b/.test(src) &&
    /ref=\{collapseRef\}/.test(src)
  );
}

describe('pushed screens fold their title on scroll', () => {
  const pushed = all.filter((f) => BACK_HEADER.test(f.src) && SCROLLS.test(f.src));

  it('every pushed screen with a scrolling body folds, or says why not', () => {
    const offenders = pushed
      .filter((f) => !folds(f.src) && !(f.path in FIXED) && !(f.path in PENDING))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('the exception lists hold only screens that still need them', () => {
    const stale = [...Object.keys(FIXED), ...Object.keys(PENDING)].filter((path) => {
      const file = all.find((f) => f.path === path);
      return !file || folds(file.src) || !BACK_HEADER.test(file.src);
    });
    expect(stale).toEqual([]);
  });

  it('a folding screen wires all three pieces', () => {
    const partial = all
      .filter((f) => /useCollapsingTitle\(\)/.test(f.src) && !/<CollapsingHeader\b/.test(f.src))
      .filter((f) => !folds(f.src))
      .map((f) => f.path);
    expect(partial).toEqual([]);
  });
});

describe('the status-bar inset is applied once', () => {
  it('no Screen around a back header adds a top edge of its own', () => {
    const doubled: string[] = [];
    for (const f of all.filter((file) => BACK_HEADER.test(file.src))) {
      for (const m of f.src.matchAll(/<Screen\b[^>]*>/g)) {
        const tag = m[0];
        // Only a Screen that draws the back header inside it (a loading branch may not).
        const end = f.src.indexOf('</Screen>', m.index);
        if (!BACK_HEADER.test(f.src.slice(m.index, end < 0 ? undefined : end))) continue;
        // A Modal's Screen lives in its own window and is not under this header.
        if (/\binModal\b/.test(tag)) continue;
        const edges = /edges=\{([^}]*\}?)\}/.exec(tag)?.[1];
        // No edges means the default, ['top']; `undefined` in a ternary means the same.
        if (edges === undefined || /'top'|undefined/.test(edges)) doubled.push(`${f.path}: ${tag}`);
      }
    }
    expect(doubled).toEqual([]);
  });
});
