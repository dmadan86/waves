// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Text } from 'react-native';

import { DetailRow, DetailRows } from '@/components/DetailRows';
import { cleanup, mount, press } from './covA-dom';

afterEach(cleanup);

const tint = { bg: '#eee', ink: '#333' };

describe('DetailRows', () => {
  it('draws read-only, tinted, dense and stacked rows with dividers between', async () => {
    const m = await mount(
      <DetailRows>
        <DetailRow icon="calendar" label="Date" value="Today" />
        {null}
        <DetailRow
          icon="pricetag"
          label="Kind"
          subtitle="what it was"
          value="Add"
          placeholder
          tint={tint}
          dense
        />
        <DetailRow icon="pricetag" label="Big" value="Food" tint={tint} />
        <DetailRow icon="people" label="Split" value="Equally" stacked tint={tint} />
        <DetailRow icon="people" label="Plain stacked" stacked trailing={<Text>T</Text>} />
      </DetailRows>,
    );
    const t = m.text();
    for (const s of [
      'Date',
      'Today',
      'Kind',
      'what it was',
      'Split',
      'Equally',
      'Plain stacked',
      'T',
    ])
      expect(t).toContain(s);
  });

  it('makes a row with onPress a button whose label carries the value', async () => {
    const onPress = vi.fn();
    const m = await mount(
      <DetailRows>
        <DetailRow icon="calendar" label="Date" value="Today" onPress={onPress} />
        <DetailRow
          icon="calendar"
          label="Open"
          onPress={onPress}
          expanded
          accessibilityLabel="Open it"
          accessibilityHint="hint"
        />
        <DetailRow icon="calendar" label="Shut" onPress={onPress} expanded={false} stacked />
      </DetailRows>,
    );
    expect(m.el.querySelector('[aria-label="Date, Today"]')).not.toBeNull();
    expect(m.el.querySelector('[aria-label="Shut"]')).not.toBeNull();
    await press('Date, Today');
    await press('Open it');
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});
