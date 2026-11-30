/**
 * A Save/Delete whose mutation fails must say so: a button that fails in silence
 * makes the person think it saved. Each call below once passed no error handler;
 * the source is small enough to pin that without mounting the native screens.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(join(process.cwd(), 'src', path), 'utf8');

describe('failed saves are said out loud', () => {
  it('Personal entry save and delete', () => {
    const src = read('app/personal/entry.tsx');
    expect(src).toContain('upsert.mutate(input, {\n        onSuccess,\n        onError:');
    expect(src).toContain("'entry.delete'");
  });

  it.each([
    ['app/personal/budgets.tsx', 'onSuccess: onClose, onError'],
    ['components/TagEditorSheet.tsx', 'onSuccess: onClose,\n          onError'],
    ['components/personal/AddReminderSheet.tsx', 'onSuccess: done, onError'],
    [
      'components/ExpenseComments.tsx',
      "flag.mutate(\n        { commentId: row.id, flag: picked === 'report' },\n        { onError",
    ],
    ['components/SettlementProof.tsx', "'settlement.proof.remove'"],
    ['components/company/CompanyEntryPhotos.tsx', "'company.photo.remove'"],
    ['app/settings/packs.tsx', "'packs.request'"],
    ['app/dates/edit.tsx', 'onError: () => toast.show(t.couldNotSave'],
    ['data/personalDates.ts', 'onSuccess: onDone, onError'],
  ])('%s', (file, needle) => {
    expect(read(file)).toContain(needle);
  });

  it('agent-access and role toggles toast on failure', () => {
    expect(
      read('components/company/AgentAccessSection.tsx').match(/onError: \(\) => toast/g),
    ).toHaveLength(2);
    expect(read('components/company/CompanyTeamCard.tsx')).toContain('{ onError }');
  });
});
