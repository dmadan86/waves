import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A delete or save that fails must say so, and a delete asks first.
const read = (path: string): string => readFileSync(join(__dirname, '../src/app', path), 'utf8');

describe('personal deletes and saves fail out loud', () => {
  it.each([
    'personal/loans.tsx',
    'investments/[id].tsx',
    'rentals/[id].tsx',
    'vehicles/licence.tsx',
    'vehicles/[id].tsx',
    'kids/[id].tsx',
    'kids/item.tsx',
  ])('%s tells the person when a delete fails', (path) => {
    expect(read(path)).toMatch(
      /catch \(caught\) \{\s*toast\.show\(\s*friendlyError\(caught, t\.comments\.couldNotDelete/,
    );
  });
  it('deletes the parent record last, so a failed delete can be tried again', () => {
    const loans = read('personal/loans.tsx');
    expect(loans.indexOf('await remove.mutateAsync(id);')).toBeLessThan(
      loans.indexOf('await remove.mutateAsync(loan.id);'),
    );
    const inv = read('investments/[id].tsx');
    expect(inv.indexOf('await del.mutateAsync(txnId);')).toBeLessThan(
      inv.indexOf('await del.mutateAsync(inv.id);'),
    );
    const rent = read('rentals/[id].tsx');
    expect(rent.indexOf('await del.mutateAsync(txnId);')).toBeLessThan(
      rent.indexOf('await del.mutateAsync(prop.id);'),
    );
    expect(rent.match(/await del\.mutateAsync\(prop\.id\)/g)).toHaveLength(1);
  });
  it('the licence asks before deleting', () => {
    const src = read('vehicles/licence.tsx');
    expect(src.indexOf('body: v.deleteLicenceBody')).toBeGreaterThan(-1);
    expect(src.indexOf('body: v.deleteLicenceBody')).toBeLessThan(
      src.indexOf('await writes.deleteRecord(licenceId)'),
    );
  });
  it('adding an investment keeps the form open when the save fails', () => {
    const src = read('investments/add.tsx');
    expect(src).toMatch(/setError\(friendlyError\(error, t\.couldNotSave[^;]+;\s*return;/);
    expect(src).toContain('{error ? <Callout tone="negative">{error}</Callout> : null}');
  });
});
