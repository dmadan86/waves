/**
 * The dashboard header row, as Home draws it: a round mark (your photo, or the company's
 * logo) at the start, the space's name with a chevron that opens the space switcher, one
 * muted line under it, then round icon buttons (bell, ⋮) at the end.
 *
 * `ScenicScreen` draws the row twice (white over the photo, theme ink once scrolled), so
 * this takes the `ink` and `solid` it is handed and owns no state: the switcher sheet and
 * the menus belong to the screen (see `useDashboardSwitch`), drawn once outside the row.
 */
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { TabIconButton } from '@/components/home/TabHeader';
import { useStrings } from '@/i18n';
import { measureAnchor } from '@/lib/measureAnchor';

/** A soft shadow under the white copy, so it reads on the brightest sky. */
const SHADOW = {
  textShadowColor: 'rgba(0,0,0,0.35)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
};

export interface DashboardHeaderAction {
  readonly key: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly label: string;
  readonly onPress: () => void;
  /** A red dot for news (the bell). */
  readonly dot?: boolean;
  readonly buttonRef?: RefObject<View | null>;
}

export function DashboardHeader({
  ink,
  solid,
  leading,
  title,
  titleRef,
  onTitlePress,
  expanded = false,
  switchable = true,
  subtitleIcon,
  subtitle,
  accessory,
  actions,
}: {
  ink: string;
  solid: boolean;
  /** The round mark at the start (44dp). */
  leading: ReactNode;
  title: string;
  /** Measured to drop the switcher sheet just under the name. */
  titleRef?: RefObject<View | null>;
  onTitlePress?: () => void;
  /** The switcher is open (chevron up). */
  expanded?: boolean;
  /** False: the name is a plain heading, no chevron. */
  switchable?: boolean;
  subtitleIcon: keyof typeof Ionicons.glyphMap;
  subtitle: string;
  /** Drawn after the subtitle, e.g. a role pill. */
  accessory?: ReactNode;
  actions: readonly DashboardHeaderAction[];
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Row style={{ flex: 1, alignItems: 'center', gap: theme.spacing.sm }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Pressable
          ref={titleRef}
          accessibilityRole="button"
          accessibilityLabel={switchable ? `${title}, ${t.spaces.pillLabel}` : title}
          accessibilityState={{ expanded }}
          disabled={!switchable}
          onPress={onTitlePress}
          hitSlop={6}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            alignSelf: 'flex-start',
            maxWidth: '100%',
          }}
        >
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              color: ink,
              fontSize: 18,
              lineHeight: 23,
              fontWeight: '700',
              flexShrink: 1,
              ...(solid ? null : SHADOW),
            }}
          >
            {title}
          </Text>
          {switchable ? (
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={iconSize.md}
              color={ink}
            />
          ) : null}
        </Pressable>
        <Row style={{ alignItems: 'center', gap: 4 }}>
          <Ionicons name={subtitleIcon} size={iconSize.sm} color={ink} />
          <Text
            numberOfLines={1}
            style={{
              color: ink,
              fontSize: 12,
              lineHeight: 16,
              opacity: 0.85,
              flexShrink: 1,
              ...(solid ? null : SHADOW),
            }}
          >
            {subtitle}
          </Text>
          {accessory ?? null}
        </Row>
      </View>
      {actions.map((a) => (
        <TabIconButton
          key={a.key}
          icon={a.icon}
          label={a.dot ? `${a.label}, ${t.tagNew}` : a.label}
          onPress={a.onPress}
          dot={a.dot}
          buttonRef={a.buttonRef}
        />
      ))}
    </Row>
  );
}

/**
 * The space switcher behind the header's name: the ref to measure, whether it is open,
 * and where it drops from. Hand `ref` to `titleRef`, `toggle` to `onTitlePress`, and the
 * rest to a `SpaceSwitchSheet` drawn once in the screen's overlays.
 */
export function useDashboardSwitch(): {
  ref: RefObject<View | null>;
  open: boolean;
  anchorBottom: number | null;
  toggle: () => void;
  close: () => void;
} {
  const ref = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const toggle = (): void => {
    if (open) return setOpen(false);
    measureAnchor(ref, (a) => {
      setAnchorBottom(a ? a.y + a.height : null);
      setOpen(true);
    });
  };
  return { ref, open, anchorBottom, toggle, close: () => setOpen(false) };
}
