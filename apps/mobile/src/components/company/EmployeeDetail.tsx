/**
 * The pieces of the employee detail screen an admin opens: the "Amount to pay" card,
 * a selectable pending row, the green ready note, and the three action tiles.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';

import { useArt } from '@/components/company/dashboard/art';
import { companyInk } from '@/components/company/ink';

type Icon = keyof typeof Ionicons.glyphMap;

/** A receipt with a rupee and a timer badge, in the house violet palette. */
export function ReceiptTimerArt({ size = 96 }: { size?: number }) {
  const { V1, V2, V4, PAPER } = useArt();
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityElementsHidden>
      <Rect x="10" y="26" width="34" height="40" rx="8" fill={V1} />
      <Rect x="26" y="10" width="46" height="62" rx="9" fill={PAPER} stroke={V2} strokeWidth="2" />
      <Circle cx="49" cy="30" r="9" fill={V2} />
      <Path d="M45 26h8M45 30h8M47 26l6 8" stroke={V4} strokeWidth="2.2" strokeLinecap="round" />
      <Rect x="36" y="46" width="26" height="4" rx="2" fill={V2} />
      <Rect x="36" y="55" width="18" height="4" rx="2" fill={V2} />
      <Circle cx="68" cy="66" r="16" fill={V4} />
      <Circle cx="68" cy="66" r="9" fill="none" stroke={PAPER} strokeWidth="2.4" />
      <Path d="M68 61v5l3 2" stroke={PAPER} strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export function AmountCard({
  label,
  lead,
  fraction,
  caption,
}: {
  label: string;
  lead: string;
  fraction: string;
  caption: string;
}) {
  const theme = useTheme();
  return (
    <StandardCard style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="wallet-outline" size={iconSize.base} color={theme.color.textMuted} />
          <Text variant="caption" tone="muted">
            {label}
          </Text>
        </View>
        <Text
          variant="heading"
          accessibilityLabel={`${label}: ${lead}${fraction}`}
          style={{ fontSize: 30, lineHeight: 36, fontWeight: '800' }}
        >
          {lead}
          <Text
            variant="heading"
            tone="faint"
            style={{ fontSize: 30, lineHeight: 36, fontWeight: '500' }}
          >
            {fraction}
          </Text>
        </Text>
        <Text variant="caption" tone="muted">
          {caption}
        </Text>
      </View>
      <ReceiptTimerArt size={88} />
    </StandardCard>
  );
}

export function DueRow({
  checked,
  icon,
  title,
  date,
  receipt,
  amount,
  onToggle,
  onOpen,
}: {
  checked: boolean;
  icon: Icon;
  title: string;
  date: string;
  receipt?: string;
  amount: string;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const theme = useTheme();
  return (
    <StandardCard style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={title}
        hitSlop={8}
        onPress={onToggle}
      >
        <Ionicons
          name={checked ? 'checkbox' : 'square-outline'}
          size={iconSize.lg}
          color={checked ? theme.color.brand : theme.color.textMuted}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${amount}`}
        onPress={onOpen}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="body" numberOfLines={1} style={{ fontWeight: '700' }}>
            {title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {date}
          </Text>
          {receipt ? (
            <Text variant="micro" tone="muted">
              {`${receipt} \u{1F4F7}`}
            </Text>
          ) : null}
        </View>
        <Text variant="body" tone="negative" style={{ fontWeight: '700' }}>
          {amount}
        </Text>
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.sm}
          color={theme.color.textMuted}
        />
      </Pressable>
    </StandardCard>
  );
}

export function ReadyNote({ title, body }: { title: string; body: string }) {
  const theme = useTheme();
  const ci = companyInk(theme);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        borderRadius: theme.radius.lg,
        backgroundColor: ci.greenSoft,
      }}
    >
      <Ionicons name="shield-checkmark" size={iconSize.lg} color={ci.green} />
      <View style={{ flex: 1 }}>
        <Text variant="body" style={{ color: ci.green, fontWeight: '700' }}>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {body}
        </Text>
      </View>
    </View>
  );
}
