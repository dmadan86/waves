import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sourcePath } from './support/sourcePaths';

const SRC = resolve(__dirname, '../src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe('list guards', () => {
  it('no list passes an inline component as a separator, header, footer or empty state', () => {
    const bad = files(SRC).filter((f) =>
      /(ItemSeparatorComponent|ListHeaderComponent|ListFooterComponent|ListEmptyComponent)=\{\(\) =>/.test(
        readFileSync(f, 'utf8'),
      ),
    );
    expect(bad).toEqual([]);
  });

  it("Ask's results list is a FlashList with the group ledger's settings", () => {
    const screen = readFileSync(join(SRC, 'app/ask/results.tsx'), 'utf8');
    expect(screen).toMatch(/<FlashList/);
    expect(screen).toMatch(/drawDistance=\{1500\}/);
    expect(screen).toMatch(/getItemType=/);
    expect(screen).toMatch(/keyExtractor=\{\(item\) => item\.key\}/);
    // Rows are never mounted all at once.
    expect(screen).not.toMatch(/\.map\(\(?(item|row)\)? => \(?\s*<ResultRowView/);
  });

  it('the root provider values are memoised, not fresh literals', () => {
    const lock = readFileSync(join(SRC, 'lib/lock.tsx'), 'utf8');
    expect(lock).not.toMatch(/LockContext\.Provider\s+value=\{\{/);
    expect(lock).toMatch(/const value = useMemo\(/);
  });
});

// Every module the root layout pulls in is evaluated before the first frame.
// This walks the static imports from _layout.tsx, so growth shows up in review.
describe('cold-start import graph', () => {
  const importRe = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;
  function resolveSpec(spec: string, from: string): string | null {
    const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : resolve(dirname(from), spec);
    for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      try {
        if (statSync(base + suffix).isFile()) return base + suffix;
      } catch {
        // not this suffix
      }
    }
    return null;
  }
  function graph(entry: string): Set<string> {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const m of readFileSync(file, 'utf8').matchAll(importRe)) {
        if (!m[1].startsWith('@/') && !m[1].startsWith('.')) continue;
        const next = resolveSpec(m[1], file);
        if (next) visit(next);
      }
    };
    visit(entry);
    return seen;
  }

  it('stays within the module budget', () => {
    const modules = graph(join(SRC, 'app/_layout.tsx'));
    // Measured 2026-12-01; 443 with #2386 and StatusScrollView; 444 with lib/duplicateMembersPure.ts; 445 with lib/pendingLink.ts. Raise it on purpose, with a reason, not by accident.
    // 452: the voice Split with sheet and multi-expense review (Checkbox, SheetHeader, ListItem, parts).
    // 453: lib/moneyCalendar.ts (pure, @waves/core only): Home's needs-you bill rows use its billGlyph.
    // 454: lib/voiceLinkTrustPure.ts (pure, no imports): HoldVoiceHost issues the voice-link nonce.
    // 455: lib/safeBig.ts (pure, no imports): the shared guard for a malformed stored amount.
    // 457: voice/HeardWords.tsx (the hold strip's wrapped, animated words) and
    //      voice/SlideToCancel.tsx (a slide track that owns its touches; the bar's
    //      held touch can be lost when the voice screen opens over it).
    // 458: lib/permissionReminders.ts (pure): Home reminds about permissions that are off.
    // 460: lib/ask/history.ts and lib/askLog/setting.ts (sync/localWipe clears the Ask chat and its setting at sign-out).
    // 462: i18n/askV2.ts (Ask v2 copy) and lib/ask/statementDigest.ts (history reads an attached statement).
    // 463: i18n/kids.ts (the Kids strings; i18n/index registers every locale's table at start).
    // 464: lib/dates/clock.ts (expo-localization only): dateTimeFormat follows the phone's 12/24-hour setting.
    // 465: i18n/ledgerImport.ts (the import chooser and spreadsheet-import strings).
    // 466: i18n/switcher.ts (the switcher-bonus and import-benefits strings).
    // 468: lib/screenshots.ts + lib/secretScreen.ts (the root blocks screenshots unless allowed).
    // 473: lib/ask/sessionStore.ts, lib/ask/sessions.ts, lib/dates/day.ts and i18n/askSessions.ts
    //      (sync/localWipe wipes the Ask day sessions at sign-out; the base already measured 469).
    // 474: lib/useScreenViews.ts (the one hook behind `screen_viewed`; events and eventsCore were already here).
    // 475: lib/backup/failedAt.ts (AsyncStorage only): an interrupted backup is remembered as failed.
    // 476: i18n/family.ts (the family and couple invite strings; i18n/index registers every locale's table).
    // 477: lib/afterInteractions.ts (RN 0.88 removed InteractionManager; the shim keeps its call shape).
    // 478: lib/cloud/iCloud.ts (the iCloud backup provider; its native module loads lazily).
    // 481: lib/backup/files.ts, lib/backup/localFiles.ts (a lazy shell; the expo-file-system code loads on first use) and lib/propertyDocsPure.ts (pure): the backup carries photos and documents.
    // 482: @waves/core group/familyMembers.ts (pure): the family rule moved out of the app so the web shares it.
    // 483: components/standard/CollapsingTitle.tsx (HeaderBar's large-title fold, shared by every pushed screen).
    // 485: i18n/forecast.ts (Forecast strings; i18n/index registers every locale's table) and lib/forecast/storeDb.ts + store.ts (sync/localWipe wipes the on-phone forecast at sign-out).
    // 486: planNudge/settings.ts (the Home card records "data still missing" for the weekly reminder), i18n/forecast.ts (Forecast strings; i18n/index registers every locale's table) and lib/forecast/storeDb.ts + store.ts (sync/localWipe wipes the on-phone forecast at sign-out).
    // 493: i18n/reminders.ts (Family reminders strings; i18n/index registers every locale table), lib/familyReminders/ (the flag hook and the headless alarm scheduler mounted in _layout) and the reminders core module.
    // 494: i18n/loanTerms.ts (bank-loan strings; i18n/index registers every language's copy).
    // 495: i18n/photos.ts (the group Photos tab's strings; i18n/index registers every language's copy).
    // 496: i18n/balancesSimple.ts (the simplified Balances tab's strings; i18n/index registers every language's copy).
    expect(modules.size).toBeLessThanOrEqual(496);
  });

  it('keeps the heavy, screen-only modules out of the cold-start path', () => {
    const modules = [...graph(join(SRC, 'app/_layout.tsx'))].map((f) => sourcePath(SRC, f));
    const heavy = modules.filter((f) => /pdfReaderHtml\.generated|statementImport\//.test(f));
    expect(heavy).toEqual([]);
  });
});
