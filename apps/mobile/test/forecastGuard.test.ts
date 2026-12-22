/**
 * Forecast stays what the owner decided: on the phone, behind the flag, in the standard design,
 * with no shame words and no borrowing advice.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sourcePath } from './support/sourcePaths';

const SRC = join(process.cwd(), 'src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const forecastFiles = [
  ...sources(join(SRC, 'lib/forecast')),
  ...sources(join(SRC, 'components/forecast')),
  join(SRC, 'app/personal/forecast.tsx'),
  join(SRC, 'app/settings/forecast-preview.tsx'),
  join(SRC, 'i18n/forecast.ts'),
].map((p) => [sourcePath(SRC, p), readFileSync(p, 'utf8')] as const);

const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

describe('Forecast is local-only', () => {
  it('never touches the network, the backend or the sync queue', () => {
    const offenders = forecastFiles
      .filter(([, text]) =>
        /@\/lib\/backend|@\/sync\/(?!rowCipher|serial)|fetch\(|supabase|@\/lib\/ai|ask\//.test(
          text,
        ),
      )
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('keeps its data in its own sealed file, wiped at sign-out', () => {
    expect(read('lib/forecast/storeDb.ts')).toMatch(/waves-forecast\.db/);
    expect(read('sync/localWipe.ts')).toMatch(/forgetForecastForOwner/);
  });
});

describe('Forecast is behind the flag, off by default', () => {
  it('asks the `forecast` flag or this phone’s preview switch, nothing else', () => {
    expect(read('lib/forecast/enabled.ts')).toMatch(/useFlagEnabled\('forecast'\)/);
  });

  it('mounts the Home card only on Personal and only when on', () => {
    const home = read('components/personal/PersonalToday.tsx');
    expect(home).toMatch(/!scope && forecastOn \? <ForecastHomeCard \/>/);
    expect(home.indexOf('<ForecastHomeCard')).toBeGreaterThan(home.indexOf('<VerdictCard'));
    expect(home.indexOf('<ForecastHomeCard')).toBeLessThan(home.indexOf('<AskCard'));
  });

  it('hides safe-today only on Personal when forecast is on', () => {
    expect(read('components/personal/PersonalToday.tsx')).toMatch(
      /hideSafeToday=\{!scope && forecastOn\}/,
    );
  });

  it('renders nothing on the screen when off', () => {
    expect(read('app/personal/forecast.tsx')).toMatch(/on \? <ForecastBody \/> : null/);
  });

  it('shows the preview switch only in dev and Preview builds', () => {
    expect(read('lib/forecast/enabled.ts')).toMatch(/__DEV__ \|\| .*\.preview/);
    expect(read('app/profile.tsx')).toMatch(/forecastSwitchVisible\(applicationId\(\)\)/);
  });
});

describe('Forecast uses the standard design', () => {
  const screen = read('app/personal/forecast.tsx');
  it('builds the screen from the standard parts', () => {
    for (const part of [
      'PlainHeader',
      'ListCard',
      'ListItem',
      'SectionHeader',
      'SegmentedPills',
      'OverflowMenu',
    ]) {
      expect(screen, part).toContain(part);
    }
  });

  it('draws no header, card or divider of its own', () => {
    expect(screen).not.toMatch(/accessibilityRole="header"/);
    expect(screen).not.toMatch(/borderRadius:\s*(1[2-9]|2\d)/);
    expect(screen).not.toMatch(/borderBottomWidth|StyleSheet\.hairlineWidth/);
  });

  it('opens the menu from its own anchor', () => {
    expect(screen).toMatch(/anchor=\{anchors\.anchor\}/);
  });
});

describe('Forecast copy', () => {
  const copy = read('i18n/forecast.ts');
  it('says the promise in the owner’s words', () => {
    expect(copy).toContain('Worked out on your phone. Nothing leaves it.');
  });

  it('names the two features as the owner decided', () => {
    expect(copy).toContain('todayTarget: "Today\'s target"');
    expect(copy).toContain("title: 'Forecast'");
  });

  it('words a shortfall as "Short by", never as borrowing, shame or AI', () => {
    expect(copy).toContain("shortBy: 'Short by {amount}'");
    const english = copy.slice(0, copy.indexOf('type Patch'));
    expect(english).not.toMatch(
      /\b(borrow|loan|credit card|overspent|failed|behind|safe to spend|AI)\b/i,
    );
  });

  it('never names the old brand domain', () => {
    for (const [file, text] of forecastFiles) expect(text, file).not.toMatch(/openwaves/i);
  });
});
