/** The Week view's seven bars: one per day, filled to that day's share of the busiest day. Tap a bar to open that day. */

import { Pressable, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

export interface PeriodBar {
  readonly date: string;
  readonly letter: string;
  readonly spent: bigint;
  readonly future: boolean;
  readonly today: boolean;
  /** Spoken label: "Tuesday 24 November, ₹420". */
  readonly label: string;
}

const HEIGHT = 44;

export function PeriodBars({
  bars,
  onPress,
}: {
  bars: readonly PeriodBar[];
  onPress: (date: string) => void;
}) {
  const theme = useTheme();
  const max = bars.reduce((m, b) => (b.spent > m ? b.spent : m), 0n);
  return (
    <Row style={{ gap: theme.spacing.sm }}>
      {bars.map((b) => {
        // Integer maths first; a day that spent anything keeps a visible sliver.
        const pct = max > 0n && b.spent > 0n ? Math.max(8, Number((b.spent * 100n) / max)) : 0;
        return (
          <Pressable
            key={b.date}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            disabled={b.future}
            onPress={() => onPress(b.date)}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              gap: 4,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View
              style={{
                width: '100%',
                height: HEIGHT,
                borderRadius: theme.radius.sm,
                justifyContent: 'flex-end',
                overflow: 'hidden',
                backgroundColor: b.future ? theme.color.border : theme.color.brandSoft,
                borderWidth: b.today ? 1.5 : 0,
                borderColor: theme.color.brand,
              }}
            >
              <View style={{ height: `${pct}%`, backgroundColor: theme.color.brand }} />
            </View>
            <Text
              variant="micro"
              tone={b.today ? 'default' : 'muted'}
              style={b.today ? { fontWeight: '700' } : undefined}
            >
              {b.letter}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}
