import { describe, expect, it } from 'vitest';
import { ItemNameField, QuickNameChips } from '@/components/kids/ItemFormParts';
import { text } from './render';

describe('ItemFormParts', () => {
  it('shows the item input label and quick presets', () => {
    const out = text(
      <>
        <ItemNameField
          value=""
          onChange={() => {}}
          placeholder="e.g. School shoes"
          label="Item name"
          disabled={false}
        />
        <QuickNameChips
          selected={null}
          label={(p) => String(p)}
          onPick={() => {}}
          disabled={false}
        />
      </>,
    );
    expect(out).toContain('school_fee');
    expect(out).toContain('tuition');
  });
});
