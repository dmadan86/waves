/**
 * The standard "Lent" / "Borrowed" label, and the colour of the stake it sits
 * under. Every expense-row-like place (a group's expense row, the timeline)
 * shows your stake as an amount in this colour plus this small plain secondary
 * line (no tinted pill: borrowing is normal, not an alarm), never as the long
 * "you lent ₹X" sentence; that stays in the accessibility label only.
 */

import { Text, useTheme, type Theme } from '@waves/ui';

import { expenseCaption, type CaptionKind, type CaptionStrings } from '@/lib/expenseCaption';

/** Blue when you lent, the calm amber when you borrowed, muted when even. */
export function stakeColorFor(stake: bigint | null, theme: Theme): string {
  if (stake === null || stake === 0n) return theme.color.textMuted;
  if (stake > 0n) return theme.scheme === 'dark' ? '#7AA2FF' : '#2563EB';
  return theme.color.oweText;
}

export function StakePill({ label }: { label: string; kind?: CaptionKind; color?: string }) {
  const theme = useTheme();
  return (
    <Text
      numberOfLines={1}
      style={{
        flexShrink: 1,
        minWidth: 0,
        fontSize: 11,
        lineHeight: 14,
        color: theme.color.textMuted,
      }}
    >
      {label}
    </Text>
  );
}

/** The pill for a plain stake (positive lent, negative borrowed). */
export function StakeCaptionPill({ stake, strings }: { stake: bigint; strings: CaptionStrings }) {
  const theme = useTheme();
  const caption = expenseCaption(stake, strings);
  return (
    <StakePill label={caption.label} kind={caption.kind} color={stakeColorFor(stake, theme)} />
  );
}
