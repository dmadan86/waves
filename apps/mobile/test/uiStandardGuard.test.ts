/**
 * Lists, cards and headers come from the standard components (docs/design-standard.md, Rules).
 *
 * Scans src/app so a new screen cannot draw its own list row, card or header. Files in LEGACY
 * predate the rule and are migrated in follow-up PRs; each entry must still offend (a migrated
 * file is removed from the list, never left behind), and none may be added without a reason.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) ? [path] : [];
  });
}

const files = sources(join(SRC, 'app')).map((p) => [relative(SRC, p), readFileSync(p, 'utf8')]);

/** A per-row card: a Card/StandardCard opened within a `.map(` callback. */
function perRowCard(text: string): boolean {
  const re = /\.map\(\s*\(?[\w{}, ]*\)?\s*=>[\s\S]{0,400}?<(StandardCard|Card)\b/g;
  return re.test(text);
}

/** A hand-drawn row divider: a border switched on the row's position. */
function adHocRowDivider(text: string): boolean {
  return /border(Top|Bottom)Width:\s*(first|last|isLast|isFirst|index|i|!first|!last|divider)\b/.test(
    text,
  );
}

/** A hand-drawn card: a plain View with the surface fill and a 12-24 corner. */
function adHocCard(text: string): boolean {
  return /<View\s+style=\{\{[^}]*?(borderRadius:\s*(1[2-9]|2\d|theme\.radius\.(lg|xl)))[^}]*?\}\}/.test(
    text,
  );
}

/** A screen that draws its own header text instead of a standard header. */
function ownHeader(text: string): boolean {
  return (
    /accessibilityRole="header"/.test(text) &&
    !/(PlainHeader|ScenicHeader|PhotoHeader|DashHeader|TabHeader|PlanningHeader|PlanningScreen|PersonalTabScreen|HouseholdTabScreen|CompanyDashboardScreen)/.test(
      text,
    )
  );
}

const EXCEPTION =
  'not a list row: a form, editor, wizard, summary or hero card that matches the heuristic';
const PARTIAL = 'partly migrated: the rest needs a ListItem radio role, dimming or tint support';
const HEADER =
  'own header on purpose: a photo/hero header, a wizard stepper or a full-screen flow with no back bar';

const RULES: Record<string, { test: (text: string) => boolean; legacy: Record<string, string> }> = {
  'per-row cards (use ListCard + ListItem)': {
    test: perRowCard,
    legacy: {
      'app/friends/contacts.tsx': EXCEPTION,
      'app/group/[id]/add-bills.tsx': EXCEPTION,
      'app/group/[id]/company-vendor-order.tsx': EXCEPTION,
      'app/group/[id]/income-edit.tsx': EXCEPTION,
      'app/group/[id]/itemize.tsx': EXCEPTION,
      'app/group/[id]/recap.tsx': EXCEPTION,
      'app/group/[id]/settings.tsx': EXCEPTION,
      'app/settings/credits.tsx': EXCEPTION,
      'app/settings/pending-changes.tsx': EXCEPTION,
      'app/vehicles/[id].tsx': EXCEPTION,
    },
  },
  'hand-drawn row dividers (use ListCard + ListItem)': {
    test: adHocRowDivider,
    legacy: {
      'app/group/[id]/index.tsx': PARTIAL,
      'app/settings/import.tsx': PARTIAL,
    },
  },
  'hand-drawn cards (use StandardCard / ListCard)': {
    test: adHocCard,
    legacy: {
      'app/group/[id]/company-client-add.tsx': EXCEPTION,
      'app/group/[id]/company-entry.tsx': EXCEPTION,
      'app/group/[id]/members.tsx': PARTIAL,
      'app/join.tsx': EXCEPTION,
      'app/new-company.tsx': EXCEPTION,
      'app/personal/loans.tsx': EXCEPTION,
      'app/phone.tsx': EXCEPTION,
      'app/settings/delete-account.tsx': EXCEPTION,
      'app/settings/invite.tsx': EXCEPTION,
      'app/voice.tsx': EXCEPTION,
      'app/welcome.tsx': EXCEPTION,
    },
  },
  'own screen header (use the standard header)': {
    test: ownHeader,
    legacy: {
      'app/(tabs)/captures.tsx': HEADER,
      'app/friends/person/[key]/settle.tsx': HEADER,
      'app/group/[id]/add-expense.tsx': HEADER,
      'app/personal/setup.tsx': HEADER,
      'app/start.tsx': HEADER,
      'app/welcome.tsx': HEADER,
    },
  },
};

describe('lists, cards and headers use the standard components', () => {
  for (const [name, rule] of Object.entries(RULES)) {
    it(`no new ${name}`, () => {
      const offenders = files
        .filter(([path, text]) => rule.test(text) && !(path in rule.legacy))
        .map(([path]) => path);
      expect(offenders).toEqual([]);
    });
    it(`every legacy entry for ${name} still offends`, () => {
      const stale = Object.keys(rule.legacy).filter((path) => {
        const found = files.find(([file]) => file === path);
        return !found || !rule.test(found[1]);
      });
      expect(stale).toEqual([]);
    });
  }
});

/** Captions are sentence case (docs/design-standard.md, Use this not that): no shouting labels. */
describe('no uppercase captions', () => {
  it("no screen or component sets textTransform: 'uppercase'", () => {
    const all = sources(SRC).filter((p) => !p.endsWith('groupExportHtml.ts'));
    const offenders = all
      .filter((p) => /textTransform:\s*'uppercase'/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(SRC, p));
    expect(offenders).toEqual([]);
  });
});

/** Screens already moved onto theme tokens: no hex colours, raw corner radii or font sizes. */
const TOKEN_CLEAN = [
  'app/settings/import.tsx',
  'app/settings/account.tsx',
  'app/new-group.tsx',
  'app/group/[id]/settings.tsx',
];

describe('token-clean screens', () => {
  for (const path of TOKEN_CLEAN) {
    it(`${path} uses theme colour, radius and typography tokens only`, () => {
      const text = readFileSync(join(SRC, path), 'utf8');
      expect(text.match(/['"]#[0-9a-fA-F]{3,8}['"]/g) ?? []).toEqual([]);
      expect(text.match(/borderRadius:\s*\d+/g) ?? []).toEqual([]);
      expect(text.match(/fontSize:\s*\d+/g) ?? []).toEqual([]);
    });
  }
});

/** Files cleared of hex colours in the drift sweep (borders, radii and sizes still to do). */
const HEX_CLEAN = [
  'app/settings/pending-changes.tsx',
  'app/friends/person/[key]/settle.tsx',
  'components/QuickExpenseSheet.tsx',
];

describe('hex-clean files', () => {
  for (const path of HEX_CLEAN) {
    it(`${path} has no hex colour literals`, () => {
      const text = readFileSync(join(SRC, path), 'utf8');
      expect(text.match(/['"]#[0-9a-fA-F]{3,8}['"]/g) ?? []).toEqual([]);
    });
  }
});

/**
 * Every ⋮ opens `OverflowMenu` (docs/design-standard.md, Rules). A file that draws the
 * ellipsis-vertical glyph without ever naming OverflowMenu is a hand-rolled menu. The allow-list
 * is the current exceptions (the glyph's menu lives in a parent); it only ever shrinks.
 */
const DOTS_LEGACY = [
  'components/GroupHero.tsx',
  'components/TripRates.tsx',
  'components/company/work/AttendanceToolbar.tsx',
  'components/company/work/WorkSummaryControls.tsx',
  'components/company/work/WorkTaskSections.tsx',
];

describe('⋮ buttons use OverflowMenu', () => {
  const dots = sources(SRC)
    .map((p) => [relative(SRC, p), readFileSync(p, 'utf8')] as const)
    .filter(([, text]) => /ellipsis-vertical/.test(text) && !/OverflowMenu/.test(text));
  it('no new file draws a ⋮ without OverflowMenu', () => {
    expect(dots.map(([path]) => path).filter((path) => !DOTS_LEGACY.includes(path))).toEqual([]);
  });
  it('every allow-listed file still offends', () => {
    expect(DOTS_LEGACY.filter((path) => !dots.some(([file]) => file === path))).toEqual([]);
  });
});

/**
 * A header that scrolls away with the page leaves the body drawing under the status bar on
 * edge-to-edge Android (the clock and icons over the first row), unless the screen backs the bar
 * once it has scrolled. Such a screen uses `StatusScrollView` / `useStatusScrim`; a plain
 * `ScrollView` whose first child is the header does not.
 */
const HEADER_TAG =
  /<(ScenicHeader|PlainHeader|HouseholdTabHeader|DashHeader|PhotoHeader|TabHeader|TabHeaderBar|PlanningHeader|HeaderBar|ImportHeader|ScreenHero|ExpenseBanner)\b/;

function headerScrollsUnderStatusBar(text: string): boolean {
  if (/StatusScrollView|useStatusScrim/.test(text)) return false;
  const topless = /<Screen edges=\{\[(?:\]|'bottom'\])\}>/g;
  for (let m = topless.exec(text); m; m = topless.exec(text)) {
    const end = text.indexOf('</Screen>', m.index);
    const body = text.slice(m.index, end < 0 ? undefined : end);
    const scroll = body.search(/<ScrollView(?=\s)/);
    const header = body.search(HEADER_TAG);
    if (scroll >= 0 && header >= 0 && scroll < header) return true;
  }
  // A page that is not a `Screen` at all: a bare root View, header inside its ScrollView.
  const header = text.search(/<ScenicHeader\b/);
  const scroll = text.search(/<ScrollView(?=\s)/);
  return header >= 0 && scroll >= 0 && scroll < header && !/<Screen\b/.test(text);
}

describe('a header that scrolls away does not leave the body under the status bar', () => {
  it('every such screen uses StatusScrollView or useStatusScrim', () => {
    const offenders = sources(SRC)
      .map((p) => [relative(SRC, p), readFileSync(p, 'utf8')] as const)
      .filter(([, text]) => headerScrollsUnderStatusBar(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
