/* eslint-disable import/first */
// @ts-nocheck -- react-native-web and react-dom/server ship no types here; this file only times renders.
/**
 * Render cost of the "between others" list at 200 members (200 rows), before and after the move
 * onto ListCard + ListItem. Server-renders the real row components through react-native-web with
 * the theme and avatar stubbed, so it times the row trees themselves. `Legacy*` is the
 * hand-rolled Tile row this replaced, kept here as the baseline.
 */
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => await import('react-native-web'));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/lib/dateTimeFormat', () => ({
  dateTimeFormat: () => ({ format: () => '3 Nov 2026' }),
}));
vi.mock('@waves/ui', async () => {
  const { View, Text: RNText } = await import('react-native-web');
  const { createElement } = await import('react');
  const theme = {
    color: new Proxy({}, { get: () => '#000' }),
    spacing: new Proxy({}, { get: () => 8 }),
    radius: new Proxy({}, { get: () => 12 }),
  };
  return {
    useTheme: () => theme,
    iconSize: { sm: 14, md: 20 },
    directionalIcon: (n: string) => n,
    Row: (p: { style?: object; children?: unknown }) =>
      createElement(View, { style: [{ flexDirection: 'row' }, p.style] }, p.children),
    Text: (p: { style?: object; children?: unknown }) => createElement(RNText, p),
    MoneyText: (p: { amount: bigint }) => createElement(RNText, null, String(p.amount)),
  };
});

import { Pressable, View } from 'react-native';
import { useTheme, Row, Text, MoneyText } from '@waves/ui';

import { OtherRow } from '../src/components/settle/SettleRows';
import { rowPosition } from '../src/lib/settleRowLabels';

const N = 200;
const rows = Array.from({ length: N }, (_, i) => ({
  from: `Member ${i}`,
  to: `Member ${(i + 1) % N}`,
  amount: BigInt(1000 + i),
}));

function LegacyRow({ r }: { r: (typeof rows)[number] }) {
  const theme = useTheme();
  return h(
    Pressable,
    {
      accessibilityRole: 'button',
      accessibilityLabel: `${r.from}. ${r.amount}`,
      onPress: () => {},
    },
    h(
      View,
      {
        style: {
          borderBottomWidth: 1,
          paddingVertical: 8,
          minHeight: 56,
          justifyContent: 'center',
        },
      },
      h(
        Row,
        { style: { gap: theme.spacing.md, alignItems: 'center' } },
        h(View, { style: { flexDirection: 'row' } }, h(View, { style: { width: 30 } })),
        h(
          View,
          { style: { flex: 1, minWidth: 0 } },
          h(Text, { numberOfLines: 1 }, r.from),
          h(Row, null, h(Text, { numberOfLines: 1 }, r.to)),
        ),
        h(View, null, h(MoneyText, { amount: r.amount })),
      ),
    ),
  );
}

const legacy = (n = N) =>
  h(
    View,
    null,
    rows.slice(0, n).map((r, i) => h(LegacyRow, { key: i, r })),
  );
const current = (n = N) =>
  h(
    View,
    null,
    rows.slice(0, n).map((r, i) =>
      h(OtherRow, {
        key: i,
        position: rowPosition(i === 0, i === N - 1),
        who: `${r.from} pays ${r.to}`,
        fromName: r.from,
        toName: r.to,
        fromGhost: false,
        toGhost: false,
        amount: r.amount,
        currency: 'USD',
        locale: 'en-US',
        onPress: () => {},
      }),
    ),
  );

function median(make: () => ReturnType<typeof h>): number {
  for (let i = 0; i < 3; i++) renderToString(make()); // warm up
  const runs = Array.from({ length: 9 }, () => {
    const t = performance.now();
    renderToString(make());
    return performance.now() - t;
  });
  return runs.sort((a, b) => a - b)[4]!;
}

describe('settle list render cost, 200 rows', () => {
  it('renders every row and reports before/after', () => {
    expect(renderToString(current()).match(/pays Member/g)?.length).toBe(N);
    // 30 rows is what the list mounts at once (about two screens of rows).
    const out = [200, 30].map(
      (n) =>
        `${n} rows: before ${median(() => legacy(n)).toFixed(1)} ms, after ${median(() => current(n)).toFixed(1)} ms`,
    );
    console.log(`BENCH ${out.join(' | ')}`);
    const after = median(current);
    expect(after).toBeGreaterThan(0);
  }, 60_000);
});
