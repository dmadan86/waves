/**
 * Every household bar tab on its Home's dashboard (owner, 2026-12-12: the tabs match the Home's
 * blue photo hero, as Personal's do). Home, Transactions, Planning, Reports and Money open on the
 * same `DashboardScreen`: the photograph behind the header row, the tab's first card riding up
 * over its foot, the rest scrolling underneath, pull to refresh.
 *
 * The header row is the household Home's own (`useHouseholdDashboardHeader`): its photo, its name
 * (the space switcher), one line under it, then three round buttons and the ⋮. A tab's own actions
 * (search, add) take the first of the three places, before the bell and the mic, so the row never
 * holds more than Home's does.
 */
import { useState, type ReactNode, type RefObject } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, View } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

import {
  DashboardHeader,
  useDashboardSwitch,
  type DashboardHeaderAction,
} from '@/components/dashboard/DashboardHeader';
import { DashboardScreen, type DashboardListParts } from '@/components/dashboard/DashboardScreen';
import { useGroupPhotoUrl } from '@/components/GroupPhoto';
import { useHouseholdHeader } from '@/components/household/HouseholdTabHeader';
import { OverflowMenu } from '@/components/OverflowMenu';
import { SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import { useGroup } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

/** Round buttons before the ⋮, as on the household Home: the tab's own first, then bell and mic. */
const HEADER_BUTTONS = 2;

/**
 * The household Home's header row and the sheets it opens. `header` goes to `DashboardScreen`'s
 * `header`, `overlays` into its `overlays` (drawn once, outside the scroll).
 */
export function useHouseholdDashboardHeader(
  groupId: string,
  {
    subtitle,
    subtitleIcon,
    actions = [],
    onBell,
  }: {
    subtitle: string;
    subtitleIcon: keyof typeof Ionicons.glyphMap;
    /** The tab's own round buttons (search, add); they come before the bell and the mic. */
    actions?: readonly DashboardHeaderAction[];
    /** Home opens Upcoming in place; every other tab goes to it. */
    onBell?: () => void;
  },
): { header: (ink: string, solid: boolean) => ReactNode; overlays: ReactNode } {
  const { t } = useStrings();
  const household = useHouseholdHeader(groupId, onBell);
  const { group } = useGroup(groupId);
  const photo = useGroupPhotoUrl(group.data?.photo_path ?? null);
  const menu = useOverflowAnchor();
  const [menuOpen, setMenuOpen] = useState(false);
  const spaceSwitch = useDashboardSwitch();
  const fallback: DashboardHeaderAction[] = [
    {
      key: 'bell',
      icon: 'notifications-outline',
      label: household.bell.label,
      dot: household.bell.dot,
      onPress: household.bell.onPress,
    },
    { key: 'mic', icon: 'mic-outline', label: household.mic.label, onPress: household.mic.onPress },
  ];
  const buttons = [...actions, ...fallback].slice(0, Math.max(HEADER_BUTTONS, actions.length));
  buttons.push({
    key: 'more',
    icon: 'ellipsis-vertical',
    label: t.group.more,
    buttonRef: menu.ref,
    onPress: () => menu.open(() => setMenuOpen(true)),
  });
  return {
    header: (ink, solid) => (
      <DashboardHeader
        ink={ink}
        solid={solid}
        leading={<HouseholdMark photo={photo} />}
        title={household.name}
        titleRef={spaceSwitch.ref}
        onTitlePress={spaceSwitch.toggle}
        expanded={spaceSwitch.open}
        subtitleIcon={subtitleIcon}
        subtitle={subtitle}
        actions={buttons}
      />
    ),
    overlays: (
      <>
        <OverflowMenu
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          anchor={menu.anchor}
          items={household.items}
        />
        <SpaceSwitchSheet
          current={groupId}
          open={spaceSwitch.open}
          anchorBottom={spaceSwitch.anchorBottom}
          onClose={spaceSwitch.close}
        />
      </>
    ),
  };
}

/**
 * A household bar tab on the dashboard shell. `card` rides on the photograph; `children` scroll
 * under it, or `list` draws a virtualised body instead (see `DashboardScreen`).
 */
export function HouseholdTabScreen({
  groupId,
  title,
  icon,
  actions,
  onBell,
  card,
  children,
  list,
  overlays,
}: {
  groupId: string;
  /** The tab's name, on the line under the household's name. */
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  actions?: readonly DashboardHeaderAction[];
  onBell?: () => void;
  card: (blurTarget: RefObject<View | null>) => ReactNode;
  children?: ReactNode;
  list?: (parts: DashboardListParts) => ReactNode;
  overlays?: ReactNode;
}) {
  const theme = useTheme();
  const head = useHouseholdDashboardHeader(groupId, {
    subtitle: title,
    subtitleIcon: icon,
    actions,
    onBell,
  });
  return (
    <DashboardScreen
      header={head.header}
      card={card}
      list={list}
      overlays={
        <>
          {head.overlays}
          {overlays}
        </>
      }
    >
      {children ? (
        <View style={{ paddingTop: theme.spacing.sm, gap: theme.spacing.md }}>{children}</View>
      ) : null}
    </DashboardScreen>
  );
}

/** The household's round mark in the dashboard header: its photo, or a home on the brand tint. */
export function HouseholdMark({ photo }: { photo: string | null }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
      }}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          accessibilityIgnoresInvertColors
          style={{ width: 44, height: 44 }}
        />
      ) : (
        <Ionicons name="home-outline" size={iconSize.md} color={theme.color.brand} />
      )}
    </View>
  );
}
