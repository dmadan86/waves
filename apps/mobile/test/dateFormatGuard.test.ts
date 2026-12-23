/**
 * Dates and times people read follow the phone: its language and region for
 * day order, month names and digits, and its 12/24-hour setting for times.
 *
 * Every formatter comes from `dateTimeFormat` (which applies the phone's clock)
 * or the helpers in `lib/dates/format`. This scans the source so no file builds
 * a display date by hand again: no `toLocaleDateString`/`toLocaleTimeString`,
 * no bare `new Intl.DateTimeFormat` (except the 'en-CA' trick that makes an ISO
 * key, which no one reads), no `new Date(…).toLocaleString`, no month-name
 * tables and no pinned 12/24-hour clock.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sourcePath } from './support/sourcePaths';

const SRC = join(process.cwd(), 'src');

/** The only files allowed to construct a formatter themselves. */
const HOME = new Set(['lib/dateTimeFormat.ts', 'lib/dates/clock.ts', 'lib/dates/format.ts']);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = sources(SRC)
  .map((p) => [sourcePath(SRC, p), readFileSync(p, 'utf8')] as const)
  .filter(([p]) => !HOME.has(p) && p !== 'i18n/index.ts');

const RULES: readonly [string, RegExp][] = [
  ['toLocaleDateString / toLocaleTimeString', /\.toLocale(?:Date|Time)String\(/],
  ['new Intl.DateTimeFormat (use dateTimeFormat)', /new Intl\.DateTimeFormat\((?!\s*'en-CA')/],
  ['Date#toLocaleString (use formatDateTime)', /new Date\([^)]*\)\.toLocaleString\(/],
  ['a month-name table (use Intl)', /['"](?:Jan|January)['"],\s*['"](?:Feb|February)['"]/],
  [
    'a pinned 12/24-hour clock (the phone decides)',
    /\bhour12:\s*(?:true|false)|hourCycle:\s*'h(?:11|12|23|24)'/,
  ],
];

describe('dates and times use the phone format helpers', () => {
  for (const [what, pattern] of RULES) {
    it(`no file uses ${what}`, () => {
      const offenders = files.filter(([, text]) => pattern.test(text)).map(([p]) => p);
      expect(offenders).toEqual([]);
    });
  }

  it('the guard still sees the source tree', () => {
    expect(files.length).toBeGreaterThan(100);
  });
});
