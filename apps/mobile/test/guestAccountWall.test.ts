/**
 * The two rooms a guest account may not enter, and every door to them.
 *
 * A guest session is a real anonymous account — it can start a group, add
 * expenses, settle up — and the ceilings on it (`lib/guestGuard`) are about how
 * *much*. The private ledger is a different rule and a harder one: it keeps its
 * value under an identity a guest has no way back into, so it asks for an
 * email or a phone before opening.
 *
 * A rule like that is only worth as much as its least-guarded door, and there
 * are more doors than there are screens: a tab, a pushed screen, a deep link
 * into one message, a "Just me" chip on three different sheets. This suite
 * walks the remaining doors. It reads source rather than rendering, like
 * `screenHeroShape` and `captureGroupHandoff`, because these screens pull in
 * Reanimated and gesture-handler through their sheets and this suite runs in
 * node — but "does this door ask" is legible in the text.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '../src');
const source = (relativePath: string): string => readFileSync(join(SRC, relativePath), 'utf8');

describe('the private ledger asks for an account', () => {
  it('turns a guest away at the guard', () => {
    expect(source('components/PersonalGuard.tsx')).toMatch(
      /if \(isGuest\) return <SignInWall area="personal" \/>;/,
    );
  });

  it('walls the Me tab outside the ledger, not inside it', () => {
    const me = source('app/(tabs)/me.tsx');
    expect(me).toMatch(/if \(isGuest\) return <SignInWall area="personal" \/>;/);
    // The body is a second component, so a guest mounts none of it: no mirror
    // read, no month, no prompt.
    expect(me).toMatch(/function MeLedger\(\)/);
    const outer = me.slice(
      me.indexOf('export default function MeScreen()'),
      me.indexOf('function MeLedger()'),
    );
    expect(outer).not.toMatch(/usePersonalLedger/);
  });

  it('keeps "Just me" off every sheet that offers a destination', () => {
    // One switch, three doors. `usePersonalOffered` is the switch; a door that
    // named `isGuest` itself would be a fourth opinion about the same rule.
    for (const path of [
      'components/DestinationPicker.tsx',
      'app/(tabs)/captures.tsx',
      'app/capture.tsx',
    ]) {
      const screen = source(path);
      expect(screen).toMatch(/usePersonalOffered/);
      expect(screen).toMatch(/personalOffered/);
    }
  });
});

describe('the wall itself', () => {
  const wall = source('components/SignInWall.tsx');

  it('offers linking, not signing in as somebody else', () => {
    // From a guest session, signing in is a swap rather than an upgrade: the
    // groups made this afternoon would be left behind an account with no
    // address. `/settings/account` links an email or a phone to *this* session.
    expect(wall).toMatch(/router\.push\('\/settings\/account'\)/);
    expect(wall).not.toMatch(/'\/sign-in'|'\/sign-up'/);
  });

  it('says why in the language the app is in', () => {
    expect(wall).toMatch(/t\.signInWall\.title/);
    expect(wall).toMatch(/t\.signInWall\.personalBody/);
    expect(wall).not.toMatch(/"[A-Z][a-z]+ [a-z ]+"/);
  });
});
