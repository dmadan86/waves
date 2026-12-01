/**
 * Pieces of the Personal setup wizard: the option cards, one bill row and the
 * wallet picture on the first step. Colours come from the theme only.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { CurrencyCode } from '@waves/core';
import { AmountField, Card, iconSize, Row, Text, useTheme } from '@waves/ui';

import type { IconName } from '@/lib/wizardIcons';

const TINTS = ['sky', 'lilac', 'mint', 'peach', 'coral'] as const;
export const tintAt = (i: number): (typeof TINTS)[number] => TINTS[i % TINTS.length]!;

/** Pick one: 2-up cards, a last odd card spans the row. A pick only marks; Continue moves on. */
export function OptionGrid<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; icon: IconName }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  const lastWide = options.length % 2 === 1;
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {options.map((o, i) => {
        const on = o.value === value;
        const tint = theme.tint[tintAt(i)];
        const wide = lastWide && i === options.length - 1;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ flexBasis: wide ? '100%' : '47%', flexGrow: 1 }}
          >
            <Card
              padded={false}
              style={{
                alignItems: 'center',
                gap: theme.spacing.xs,
                paddingVertical: theme.spacing.md,
                paddingHorizontal: theme.spacing.sm,
                borderWidth: 2,
                borderColor: on ? theme.color.brand : 'transparent',
                backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
              }}
            >
              {on ? (
                <View
                  style={{
                    position: 'absolute',
                    top: theme.spacing.xs,
                    end: theme.spacing.xs,
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.color.brand,
                  }}
                >
                  <Ionicons name="checkmark" size={14} color={theme.color.onBrand} />
                </View>
              ) : null}
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: tint.bg,
                }}
              >
                <Ionicons name={o.icon} size={iconSize.lg} color={tint.ink} />
              </View>
              <Text
                variant="caption"
                numberOfLines={3}
                style={{ textAlign: 'center', fontWeight: '700' }}
              >
                {o.label}
              </Text>
            </Card>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** "Day of the month" with − n +, held to 1..31. */
function DayPick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const theme = useTheme();
  const btn = (delta: number, icon: 'remove' | 'add') => {
    const off = value + delta < 1 || value + delta > 31;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${icon === 'add' ? '+' : '−'}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        hitSlop={4}
        onPress={() => onChange(value + delta)}
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
          opacity: off ? 0.4 : 1,
        }}
      >
        <Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />
      </Pressable>
    );
  };
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Text variant="micro" tone="muted" numberOfLines={2} style={{ textAlign: 'center' }}>
        {label}
      </Text>
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        {btn(-1, 'remove')}
        <Text variant="body" style={{ fontWeight: '700', minWidth: 24, textAlign: 'center' }}>
          {value}
        </Text>
        {btn(1, 'add')}
      </Row>
    </View>
  );
}

/** One recurring bill: icon tile, name, amount, day of the month, delete. */
export function BillRow({
  name,
  icon,
  tintIndex,
  currency,
  amount,
  day,
  dayLabel,
  amountLabel,
  removeLabel,
  onAmount,
  onDay,
  onRemove,
}: {
  name: string;
  icon: IconName;
  tintIndex: number;
  currency: CurrencyCode;
  amount: bigint;
  day: number;
  dayLabel: string;
  amountLabel: string;
  removeLabel: string;
  onAmount: (v: bigint) => void;
  onDay: (n: number) => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  const tint = theme.tint[tintAt(tintIndex)];
  return (
    <Card style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: theme.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tint.bg,
          }}
        >
          <Ionicons name={icon} size={iconSize.md} color={tint.ink} />
        </View>
        <Text variant="body" style={{ flex: 1, fontWeight: '700' }}>
          {name}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          hitSlop={8}
          onPress={onRemove}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="trash-outline" size={iconSize.md} color={theme.color.negative} />
        </Pressable>
      </Row>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 120 }}>
          <AmountField
            currency={currency}
            value={amount}
            onChange={onAmount}
            size="compact"
            framed
            label={`${name} ${amountLabel}`}
          />
        </View>
        <DayPick label={dayLabel} value={day} onChange={onDay} />
      </Row>
    </Card>
  );
}

/** A wallet with cash, in theme colours: the first step's picture. */
export function WalletIllustration({ height = 112 }: { height?: number }) {
  const theme = useTheme();
  const lilac = theme.tint.lilac;
  const peach = theme.tint.peach;
  return (
    <View accessible={false} importantForAccessibility="no" style={{ alignItems: 'center' }}>
      <Svg width={height * 1.5} height={height} viewBox="0 0 150 100">
        <Ellipse cx="75" cy="58" rx="62" ry="38" fill={theme.color.brandSoft} />
        <G rotation="-12" origin="72, 40">
          <Rect x="48" y="14" width="52" height="34" rx="5" fill={theme.color.positiveSoft} />
          <Rect x="52" y="18" width="44" height="26" rx="3" fill={theme.color.positive} />
          <Circle cx="74" cy="31" r="7" fill={theme.color.positiveSoft} />
        </G>
        <Rect x="38" y="38" width="76" height="50" rx="9" fill={lilac.ink} />
        <Path d="M38 47 a9 9 0 0 1 9 -9 h58 a9 9 0 0 1 9 9 v4 h-76 z" fill={lilac.bg} />
        <Rect x="98" y="54" width="24" height="18" rx="6" fill={lilac.bg} />
        <Circle cx="108" cy="63" r="4" fill={peach.ink} />
        <Path
          d="M30 22 l7 6 M44 10 l2 8 M24 38 l8 2"
          stroke={peach.ink}
          strokeWidth="3"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}
