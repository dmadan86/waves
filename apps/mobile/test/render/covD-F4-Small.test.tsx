// @vitest-environment happy-dom
import { useState } from 'react';
import { Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { AmountHeader, flagFor } from '@/components/expense/AmountHeader';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { SourcePicker } from '@/components/import/SourcePicker';
import { Checkbox } from '@/components/standard/Checkbox';
import DatePicker from '@/components/standard/DatePicker';
import { RowTile } from '@/components/standard/RowTile';
import { SECTION_GAP } from '@/components/standard/sectionGap';
import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;

function Amount() {
  const [amount, setAmount] = useState(500n);
  return (
    <>
      <AmountHeader
        currency="INR"
        amount={amount}
        onAmountChange={setAmount}
        onPressCurrency={() => setAmount(1n)}
        soft
      />
      <Text>{`VAL ${amount}`}</Text>
    </>
  );
}

describe('small pieces', () => {
  it('amount header steps, ladder and currency', async () => {
    expect(flagFor('INR')).toBe('🇮🇳');
    expect(flagFor('1X')).toBeNull();
    const d = await mount(<Amount />);
    await d.tap(t.captures.amountUp);
    expect(d.has('VAL 600')).toBe(true);
    await d.tap(t.captures.amountDown);
    await d.tap(t.captures.amountDown);
    expect(d.has('VAL 400')).toBe(true);
    await d.tap('+₹100');
    expect(d.has('VAL 10400')).toBe(true);
    await d.tap(`${t.captures.currencyLabel}: INR`);
    expect(d.has('VAL 1')).toBe(true);
    await d.tap(t.captures.amountDown);
  });

  it('sheet overlay closes after its exit; choice rows press', async () => {
    const onClose = vi.fn();
    const onPress = vi.fn();
    const d = await mount(
      <SheetOverlay title="Pick one" onClose={onClose}>
        <ChoiceRow label="First" selected onPress={onPress} leading={<Text>L</Text>} />
        <ChoiceRow label="Second" onPress={onPress} leading={null} />
      </SheetOverlay>,
    );
    await d.tap('Second', -1);
    expect(onPress).toHaveBeenCalled();
    await d.tap(t.common.close);
    await d.tap(t.common.close).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 300));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('source picker: busy and error states, choices', async () => {
    const onChoose = vi.fn();
    const onExamples = vi.fn();
    let d = await mount(
      <SourcePicker
        stage={null}
        error="too_large"
        errorValues={{ mb: 5, n: 10 }}
        onChoose={onChoose}
        onExamples={onExamples}
      />,
    );
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('[role="button"]'));
    expect(buttons.length).toBeGreaterThan(1);
    const { act } = await import('react');
    for (const b of buttons) await act(async () => b.click());
    expect(onChoose).toHaveBeenCalled();
    for (const stage of ['reading', 'parsing'] as const) {
      d = await mount(
        <SourcePicker
          stage={stage}
          error={null}
          errorValues={{ mb: 0, n: 0 }}
          onChoose={onChoose}
          onExamples={onExamples}
        />,
      );
      expect(d.all().length).toBeGreaterThan(0);
    }
  });

  it('checkbox, row tile, date picker, section gap', async () => {
    const onPress = vi.fn();
    const d = await mount(
      <>
        <Checkbox checked onPress={onPress} accessibilityLabel="Tick me" />
        <Checkbox checked={false} />
        <RowTile tint="#fff">
          <Text>TILE</Text>
        </RowTile>
        <DatePicker value={new Date(2024, 0, 1)} mode="date" onChange={() => {}} />
      </>,
    );
    await d.tap('Tick me');
    expect(onPress).toHaveBeenCalled();
    expect(d.has('TILE')).toBe(true);
    expect(SECTION_GAP).toBeGreaterThan(0);
  });
});
