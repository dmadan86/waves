/**
 * The three places the family lens is wired into screens that cannot be
 * rendered here (the same source-text approach as balancesSettleOneTab):
 * the expense draft keeps the People/Families choice and the saved units
 * snapshot, the Balances lens settles settler to settler, and the
 * delete-group warning lists the families' debts under the Balances labels.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string): string =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('families wiring', () => {
  it('saves and restores the split choice and the units snapshot with the crash draft', () => {
    const source = read('app/group/[id]/add-expense.tsx');
    const draft = source.slice(source.indexOf('const draftValue: ExpenseDraft = {'));
    const saved = draft.slice(0, draft.indexOf('useDraft<ExpenseDraft>('));
    expect(saved).toMatch(/\bsavedUnits,/);
    expect(saved).toMatch(/\bsplitBy,/);
    expect(source).toMatch(/setSavedUnits\(draft\.savedUnits \?\? null\)/);
    expect(source).toMatch(/setSplitBy\(draft\.splitBy \?\? 'people'\)/);
  });

  it('settles settler to settler in both lenses, and pends by family', () => {
    const source = read('app/group/[id]/index.tsx');
    // Only a family's settler pays or collects for it (owner rule), and the
    // People lens must not bring back per-person payments a settler has paid.
    const lens = source.slice(source.indexOf('const lensLedger = useMemo('));
    expect(lens.slice(0, lens.indexOf(');'))).toMatch(
      /familiesOn\s*\?[\s\S]*?familyTransfers\(ledger\.net, units\)[\s\S]*\[familiesOn, ledger, units\]/,
    );
    expect(source).toMatch(
      /familiesOn\s*\? \(memberId: string\) => unitOf\(units, memberId\) \?\? memberId\s*: undefined/,
    );
    // Neither the hero nor the pending screen offers a payer their own payment to confirm.
    expect(source).toContain('awaitingMyConfirm(settlements.data ?? [], ledger)');
    expect(read('app/group/[id]/pending.tsx')).toContain(
      'awaitingMyConfirm(settlements.data ?? [], ledger)',
    );
  });

  it('lists the delete-group debts by family with the Balances labels', () => {
    const source = read('app/group/[id]/settings.tsx');
    const debts = source.slice(source.indexOf('const outstandingDebts'));
    expect(debts).toMatch(/warningTransfers\(ledger, group\.data\?\.units\)/);
    expect(debts).toMatch(/familyLabel\(group\.data\?\.units, memberId, nameFor\(memberId\)\)/);
  });
  it('offers family modes, child toggles and a head-backed family payer', () => {
    const source = read('app/group/[id]/add-expense.tsx');
    expect(source).toContain('t.families.eachFamilyPays');
    expect(source).toContain('setFamilyBySize');
    expect(source).toContain('const head = headOf(unit)');
    expect(source).toMatch(/seedSolePayer\(head, amount\)/);
    expect(source).toContain('setPayerFamily(id)');
    const screen = read('app/group/[id]/families.tsx');
    expect(screen).toContain('!unit || !isAdmin');
    expect(screen).toContain('t.families.countsAsChild');
    expect(screen).toContain('weights[member.id] = 0.5');
    const split = read('components/expense/SplitEditor.tsx');
    expect(split).toContain('onEntryChange(family.id, text)');
  });
});
