/** Heuristics and the rule runner shared by the list/card/header guard tests. */

import { describe, expect, it } from 'vitest';

/** A per-row card: a Card/StandardCard opened within a `.map(` callback. */
export function perRowCard(text: string): boolean {
  const re = /\.map\(\s*\(?[\w{}, ]*\)?\s*=>[\s\S]{0,400}?<(StandardCard|Card)\b/g;
  return re.test(text);
}

/** A hand-drawn row divider: a border switched on the row's position. */
export function adHocRowDivider(text: string): boolean {
  return /border(Top|Bottom)Width:\s*(first|last|isLast|isFirst|index|i|!first|!last|divider)\b/.test(
    text,
  );
}

export type GuardRules = Record<
  string,
  { test: (text: string) => boolean; legacy: Record<string, string> }
>;

/** One "no new offender" test and one "legacy entry still offends" test per rule. */
export function describeRules(
  title: string,
  files: readonly (readonly [string, string])[],
  rules: GuardRules,
): void {
  describe(title, () => {
    for (const [name, rule] of Object.entries(rules)) {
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
}
