/**
 * Balance and Settle up are one tab. The group screen has no Settle tab; the
 * Balances tab opens on the payments to settle, then everyone's balance, and
 * every old way to settle lands there.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { groupTabFromParam, settleHref } from '../src/lib/groupTab';

const read = (path: string): string => readFileSync(join(process.cwd(), 'src', path), 'utf8');

describe('group screen: one Balances tab', () => {
  const screen = read('app/group/[id]/index.tsx');

  it('has no Settle tab', () => {
    expect(screen).not.toMatch(/Settle = 'settle'/);
    expect(screen).not.toMatch(/Tab\.Settle/);
    expect(screen).not.toMatch(/<SettleBody/);
  });

  it("shows your cards, then everyone's balance, then between others, on Balances", () => {
    const body = read('components/settle/SettleBody.tsx');
    expect(screen).toContain('<SettleItemRow');
    expect(screen).toContain('useSettleItems(');
    expect(screen).toContain('useSettleTail(');
    expect(screen).toMatch(
      /\.\.\.settleItems,\s*\.\.\.ranked\.map\([\s\S]{0,80}\),\s*\.\.\.settleTail,/,
    );
    expect(body).toContain("case 'settle-owing':");
    expect(body).toContain("case 'settle-owed':");
    expect(body).toContain("case 'settle-others':");
    expect(screen).toContain('title={t.balancesSimple.everyone}');
    expect(screen).toContain('{balanceHeading}');
    expect(screen).toContain('{balanceBody(item.member, item.balance)}');
  });

  it('drops the sort toggle, the All filter, Who pays whom and the UPI subtitles', () => {
    const body = read('components/settle/SettleBody.tsx');
    expect(body).not.toMatch(/setSort|SettleSort|FilterPill|FilterChip|settleFilterAll/);
    expect(body).not.toContain('settleBetweenOthersSub');
    expect(screen).not.toContain('t.whoPaysWhom');
    expect(screen).not.toMatch(/payableAt\(member\)/);
    expect(screen).not.toContain('noUpiYet');
  });

  it('hides the Everyone list once nobody owes anybody', () => {
    expect(screen).toMatch(
      /if \(everyoneSquare\(shown, ledger\.balances\)\) return \[\.\.\.settleItems\]/,
    );
    const body = read('components/settle/SettleBody.tsx');
    expect(body).toContain('t.balancesSimple.squareTitle');
  });

  it('opens Balances on your cards with no empty band above them', () => {
    expect(screen).toMatch(
      /paddingTop:\s*tab === Tab\.Expenses \|\| tab === Tab\.Balances \? 0 : theme\.spacing\.xl/,
    );
  });

  it('keeps the missing-rates card on Balances', () => {
    expect(screen).toMatch(/activeTab === Tab\.Balances[\s\S]{0,400}<MissingRatesCard/);
  });
});

describe('settle deep links map to Balances', () => {
  it('maps tab=settle and tab=balances to the Balances tab', () => {
    expect(groupTabFromParam('settle')).toBe('balances');
    expect(groupTabFromParam('balances')).toBe('balances');
    expect(groupTabFromParam('vendors')).toBe('vendors');
    expect(groupTabFromParam('photos')).toBe('photos');
    expect(groupTabFromParam(undefined)).toBe('expenses');
  });

  it('builds the settle door as the Balances tab', () => {
    expect(settleHref('g1')).toBe('/group/g1?tab=balances');
  });

  it('keeps the old /settle route as a redirect, not a screen', () => {
    const route = read('app/group/[id]/settle.tsx');
    expect(route).toMatch(/<Redirect/);
    expect(route).toMatch(/tab: 'balances'/);
    expect(route).not.toMatch(/SettleItemRow|SettleBody/);
  });

  it('no caller pushes /group/<id>/settle any more', () => {
    for (const file of [
      'app/personal/loans.tsx',
      'app/group/[id]/settings.tsx',
      'app/group/[id]/member/[memberId].tsx',
      'app/friends/person/[key].tsx',
      'app/friends/person/[key]/settle.tsx',
      'components/home/SettleGroupList.tsx',
    ]) {
      expect(read(file), file).not.toMatch(/\/settle`/);
    }
  });
});

describe('settling keeps you in the group', () => {
  it('passes onRecorded so recording does not router.back() out of the group', () => {
    expect(read('app/group/[id]/index.tsx')).toMatch(
      /useSettleFlow\(\s*groupId,\s*lensLedger,\s*\(\) => \{?\s*setTab\(Tab\.Balances\)/,
    );
  });

  it('keeps Remind and Mark received on every owed-to-you card', () => {
    const cards = read('components/settle/YourSettleCards.tsx');
    const card = cards.slice(cards.indexOf('export function OwedCard'));
    expect(card).toMatch(/useRemind\(/);
    expect(card).toMatch(/onPress=\{remind\.open\}/);
    expect(card).toMatch(/t\.balancesSimple\.markReceived\b/);
    expect(card).toMatch(/flowRef\.current\.markReceived\(transfer\)/);
    expect(card).toMatch(/\{remind\.sheet\}/);
  });

  it('puts Confirm and Not received on the card when they say they paid', () => {
    const cards = read('components/settle/YourSettleCards.tsx');
    const card = cards.slice(cards.indexOf('export function OwedCard'));
    expect(card).toMatch(/flowRef\.current\.confirmClaims\(toConfirm\)/);
    expect(card).toMatch(/flowRef\.current\.disputeClaims\(toConfirm, debts\.memberId\)/);
    expect(card).toContain('t.balancesSimple.saysPaidOn');
    const body = read('components/settle/SettleBody.tsx');
    // The same ask-first reject the hero deck uses, then the dispute transition.
    expect(body).toMatch(/title: t\.group\.rejectTitle[\s\S]{0,400}disputeSettlement\.mutate\(/);
  });

  it('keeps Pay and Record cash on every card you pay, through the same flow', () => {
    const cards = read('components/settle/YourSettleCards.tsx');
    const card = cards.slice(
      cards.indexOf('export function OwingCard'),
      cards.indexOf('export function OwedCard'),
    );
    expect(card).toMatch(/flowRef\.current\.pay\(transfer\)/);
    expect(card).toMatch(/flowRef\.current\.markPaid\(transfer\)/);
    expect(card).toMatch(/flowRef\.current\.explainPending\(\)/);
    expect(card).toContain('t.balancesSimple.recordCash');
  });

  it('keeps the transfers between others one tap from the who-pays-whom view', () => {
    const body = read('components/settle/SettleBody.tsx');
    expect(body).toMatch(/<OthersFold[\s\S]{0,300}\/simplify`/);
  });
});
