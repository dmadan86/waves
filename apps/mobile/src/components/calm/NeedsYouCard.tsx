/** The ONE card that groups everything needing action, with its rows and inline buttons. */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { LIST_TILE } from '@/components/standard';

export function CalmButton({
  label,
  onPress,
  primary = false,
  grow = false,
  accessibilityLabel,
  icon,
  tone = 'brand',
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  /** `positive`: the soft green pill (Pick category). */
  tone?: 'brand' | 'positive' | 'outline';
  label: string;
  onPress: () => void;
  /** The single filled button of the screen's verb. */
  primary?: boolean;
  grow?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const ink = primary
    ? theme.color.onBrand
    : tone === 'positive'
      ? theme.color.incomeText
      : theme.color.brand;
  const outline = !primary && tone === 'outline';
  return (
    <Pressable
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: grow ? 1 : undefined,
        minHeight: 36,
        paddingHorizontal: theme.spacing.md,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: theme.spacing.xs,
        backgroundColor: primary
          ? theme.color.brand
          : tone === 'positive'
            ? theme.color.positiveSoft
            : outline
              ? theme.color.surface
              : theme.color.brandSoft,
        ...(outline ? { borderWidth: 1, borderColor: theme.color.border } : null),
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={iconSize.sm} color={ink} /> : null}
      <Text variant="body" style={{ fontWeight: '600', color: ink }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export interface NeedAction {
  readonly label: string;
  readonly onPress: () => void;
  readonly primary?: boolean;
  readonly accessibilityLabel?: string;
  readonly icon?: keyof typeof Ionicons.glyphMap;
  readonly tone?: 'brand' | 'positive';
}

/**
 * One thing that needs you. One action sits at the row's end; two sit below it,
 * side by side, the filled one last. Text wraps: amounts are never cut.
 */
export function NeedRow({
  icon,
  title,
  subtitle,
  subtitleTone = 'muted',
  actions,
  leading,
  iconTone = 'brand',
}: {
  iconTone?: 'brand' | 'positive';
  icon: keyof typeof Ionicons.glyphMap;
  /** Replaces the icon tile (initials, a photo). */
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  subtitleTone?: 'muted' | 'negative';
  actions: readonly NeedAction[];
}) {
  const theme = useTheme();
  const inline = actions.length === 1 ? actions[0] : undefined;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        {leading ?? (
          <View
            style={{
              width: LIST_TILE,
              height: LIST_TILE,
              borderRadius: theme.radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor:
                iconTone === 'positive' ? theme.color.positiveSoft : theme.color.brandSoft,
            }}
          >
            <Ionicons
              name={icon}
              size={iconSize.md}
              color={iconTone === 'positive' ? theme.color.incomeText : theme.color.brand}
            />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="subheading" style={{ fontWeight: '700' }}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              variant="caption"
              style={{
                color:
                  subtitleTone === 'negative' ? theme.color.negativeText : theme.color.textMuted,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {inline ? (
          <CalmButton
            label={inline.label}
            onPress={inline.onPress}
            primary={inline.primary}
            accessibilityLabel={inline.accessibilityLabel}
            icon={inline.icon}
            tone={inline.tone}
          />
        ) : null}
      </Row>
      {actions.length > 1 ? (
        <Row style={{ gap: theme.spacing.sm }}>
          {actions.map((a) => (
            <CalmButton
              key={a.label}
              grow
              label={a.label}
              onPress={a.onPress}
              primary={a.primary}
              accessibilityLabel={a.accessibilityLabel}
              icon={a.icon}
              tone={a.tone}
            />
          ))}
        </Row>
      ) : null}
    </View>
  );
}

export function NeedsYouCard({
  title,
  children,
  more,
}: {
  /** "Needs you · 3 things" */
  title: string;
  children: ReactNode;
  /** "Show 2 more" / "Show less"; omit when there is nothing to fold. */
  more?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  const [head = title, ...rest] = title.split(' · ');
  const tail = rest.join(' · ');
  return (
    <View
      style={{
        backgroundColor: theme.color.surface,
        borderRadius: 12,
        padding: theme.spacing.md,
        gap: theme.spacing.md,
      }}
    >
      <Text accessibilityRole="header" accessibilityLabel={title} variant="subheading">
        <Text variant="subheading" style={{ fontWeight: '800' }}>
          {head}
        </Text>
        {tail ? (
          <Text variant="body" tone="muted">
            {` · ${tail}`}
          </Text>
        ) : null}
      </Text>
      {children}
      {more ? (
        <Pressable
          hitSlop={{ top: 4, bottom: 4 }}
          accessibilityRole="button"
          onPress={more.onPress}
          style={{ minHeight: 36, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text variant="body" tone="brand" style={{ fontWeight: '600' }}>
            {more.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
