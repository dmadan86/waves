import { View, type TextProps } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { InviteQr } from './InviteQr';

/** The shared plan is portrait 360 wide, as tall as its rows; captured at a higher pixel size. */
export const PLAN_CARD_WIDTH = 360;
/** More payments than this are cut off with an ellipsis row; the message under the picture lists them all. */
export const PLAN_CARD_MAX_ROWS = 8;

const CREAM = '#FBF4EA';
const NAVY = '#14123A';
const MUTED = '#5F5C7A';

export interface SharedPlanCardProps {
  readonly groupName: string;
  /** "Who pays whom". */
  readonly title: string;
  /** "3 payments", already worded. */
  readonly countLabel: string;
  readonly rows: readonly {
    readonly key: string;
    readonly sentence: string;
    readonly amount: string;
  }[];
  /** A trip's recap under the payments: its total and the three numbers people repeat. */
  readonly recap?: {
    readonly title: string;
    /** "₹84,000 · 12 expenses", already worded. */
    readonly total: string;
    readonly rows: readonly {
      readonly key: string;
      readonly label: string;
      readonly amount: string;
    }[];
  } | null;
  /** The group's join link; the picture carries it as a QR and as text. */
  readonly link: string | null;
  readonly scanTitle: string;
  readonly joinLink: string;
}

/** Text that ignores the system font scale: this is a picture, not a screen. */
function T({ style, ...rest }: TextProps & { style?: object }) {
  return <Text maxFontSizeMultiplier={1} style={[{ color: NAVY }, style]} {...rest} />;
}

/**
 * The picture that goes out when "who pays whom" is shared: the group, each
 * payment, and the join link as a QR so whoever sees it in a chat can join.
 *
 * Rendered off-screen by the plan screen and captured, never shown. Fixed
 * colours, not themed: the image must read the same on every sender's phone.
 */
export function SharedPlanCard({
  groupName,
  title,
  countLabel,
  rows,
  recap,
  link,
  scanTitle,
  joinLink,
}: SharedPlanCardProps) {
  const theme = useTheme();
  const shown = rows.slice(0, PLAN_CARD_MAX_ROWS);
  return (
    <View
      style={{
        width: PLAN_CARD_WIDTH,
        backgroundColor: CREAM,
        paddingHorizontal: 20,
        paddingVertical: 22,
        gap: 14,
      }}
    >
      <View style={{ gap: 2 }}>
        <T style={{ fontSize: 22, lineHeight: 26, fontWeight: '800' }} numberOfLines={1}>
          {groupName}
        </T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <T style={{ fontSize: 14, lineHeight: 18, fontWeight: '700', color: theme.color.brand }}>
            {title}
          </T>
          <T style={{ fontSize: 13, lineHeight: 18, color: MUTED }}>{countLabel}</T>
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {shown.map((row) => (
          <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1, fontSize: 15, lineHeight: 20 }} numberOfLines={2}>
              {row.sentence}
            </T>
            <T style={{ fontSize: 15, lineHeight: 20, fontWeight: '800' }}>{row.amount}</T>
          </View>
        ))}
        {rows.length > shown.length ? (
          <T style={{ fontSize: 15, lineHeight: 20, color: MUTED }}>…</T>
        ) : null}
      </View>
      {recap ? (
        <View style={{ gap: 6, paddingTop: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <T
              style={{ fontSize: 14, lineHeight: 18, fontWeight: '700', color: theme.color.brand }}
            >
              {recap.title}
            </T>
            <T style={{ fontSize: 13, lineHeight: 18, color: MUTED }}>{recap.total}</T>
          </View>
          {recap.rows.map((row) => (
            <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <T style={{ flex: 1, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
                {row.label}
              </T>
              <T style={{ fontSize: 13, lineHeight: 18, fontWeight: '700' }}>{row.amount}</T>
            </View>
          ))}
        </View>
      ) : null}
      {link ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 }}>
          <InviteQr link={link} size={84} />
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontSize: 14, lineHeight: 18, fontWeight: '700' }}>{scanTitle}</T>
            <T style={{ fontSize: 12, lineHeight: 16, color: MUTED }}>{joinLink}</T>
            <T style={{ fontSize: 12, lineHeight: 16, color: theme.color.brand }} numberOfLines={2}>
              {link}
            </T>
          </View>
        </View>
      ) : null}
    </View>
  );
}
