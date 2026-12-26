/**
 * Review selection is a screen interaction, but the failure mode is structural:
 * hidden batch members must not count as visible checkboxes, and every batch
 * placement path must clear only drafts that actually landed. The source is
 * small enough to pin those contracts without mounting the native screen.
 *
 * A selection is simply "something is ticked": a long press ticks the first row
 * and brings the tick boxes out, and clearing the ticks puts them away. There is
 * no separate mode flag to fall out of step with the ticks.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SCREEN = readFileSync(join(process.cwd(), 'src/app/(tabs)/captures.tsx'), 'utf8');

describe('Review selection source contracts', () => {
  it('opens the picker on the group the suggestion chip already named', () => {
    const pickerSelection = SCREEN.slice(
      SCREEN.indexOf('const pickerSelection: DestinationSelection = useMemo(() => {'),
      SCREEN.indexOf('const openAssign = useCallback('),
    );

    expect(pickerSelection).toContain('destinations.get(assigningCapture.id)?.groupId');
    expect(pickerSelection).toContain("{ kind: 'existing', groupId: suggestedId }");
  });

  it('selects only visible single rows, not hidden members folded into a batch', () => {
    expect(SCREEN).toContain("feedItems.filter((item) => item.kind === 'single')");
    expect(SCREEN).toContain('selected.has(row.id) && selectableSet.has(row.id)');
  });

  it('shows tick boxes only during a selection, which a long press starts', () => {
    expect(SCREEN).toContain('const selecting = chosenRows.length > 0;');
    expect(SCREEN).toContain('ticking={selecting}');
    expect(SCREEN).not.toContain('ticking={ticking}');
    expect(SCREEN).toContain('onPress={ticking && !bare ? onToggleSelected : onAssign}');
  });

  it('keeps the long press handler during a selection, so lifting does not untick', () => {
    // React Native only drops the tap after a long press while onLongPress is set.
    const longPress = SCREEN.slice(
      SCREEN.indexOf('onLongPress={'),
      SCREEN.indexOf('delayLongPress={250}'),
    );
    expect(longPress).toContain('onToggleSelected');
    expect(longPress).not.toContain('ticking');
  });

  it('offers selecting without the gesture: in the row menu and to a screen reader', () => {
    expect(SCREEN).toContain("name: 'startSelecting', label: t.captures.select");
    expect(SCREEN).toContain('label: t.captures.select,\n');
    // A row inside an opened batch has no tick box, so its menu must not offer one.
    expect(SCREEN).toContain('selectableSet.has(capture.id) && !selected.has(capture.id)');
  });

  it('keeps the ticks when one visible row is assigned on its own', () => {
    const chooseExistingGroup = SCREEN.slice(
      SCREEN.indexOf('const chooseExistingGroup = useCallback('),
      SCREEN.indexOf('const assignToPeople = useCallback('),
    );

    expect(chooseExistingGroup).toContain("if (target.kind === 'batch')");
    expect(chooseExistingGroup).toContain('setSelected(new Set());');
    expect(chooseExistingGroup).toContain("if (target.kind === 'capture')");
    // The clearing is guarded by the batch check, not done unconditionally:
    // filing one row from its own overflow while several are ticked is a
    // different errand, and wiping the ticks would punish somebody for it.
    expect(chooseExistingGroup.indexOf("if (target.kind === 'batch')")).toBeLessThan(
      chooseExistingGroup.indexOf('setSelected(new Set());'),
    );
  });

  it('clears the ticks when a whole batch is placed into a new group', () => {
    const assignToPeople = SCREEN.slice(
      SCREEN.indexOf('const assignToPeople = useCallback('),
      SCREEN.indexOf('const closeMenu = useCallback('),
    );

    expect(assignToPeople).toContain('setSelected(new Set());');
  });

  it('keeps Just me ticks until personal placement reports which drafts landed', () => {
    const pickerMe = SCREEN.slice(
      SCREEN.indexOf("} else if (choice.kind === 'me')"),
      SCREEN.indexOf("} else if (choice.kind === 'create'"),
    );
    const bulkMe = SCREEN.slice(
      SCREEN.indexOf('accessibilityLabel={t.captures.justMePersonal}'),
      SCREEN.indexOf('label={plural(locale, chosenRows.length, t.smsInbox.addToGroup)}'),
    );

    expect(pickerMe).toContain('.then((done) =>');
    expect(pickerMe).not.toContain('setSelected(new Set());');
    expect(bulkMe).toContain('.then((done) =>');
    expect(bulkMe).not.toContain('setSelected(new Set());');
    expect(bulkMe).toContain('for (const id of done) next.delete(id);');
  });
});
