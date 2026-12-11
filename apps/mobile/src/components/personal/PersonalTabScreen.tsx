/**
 * Every Personal bar tab on Home's dashboard (owner, 2026-12-12: "the expense tab is different;
 * the others have the blue background, make it consistent"). Home, Transactions, Plan, Reports
 * and Money open on the same `DashboardScreen`: the photograph behind the header row, the tab's
 * first card riding up over its foot, the rest scrolling underneath, pull to refresh.
 *
 * The header row is Personal Home's own (`usePersonalDashboardHeader`, in PersonalTabHeader): your photo, "Personal ⌄"
 * (the space switcher), one line under it, then three round buttons and the ⋮. A tab's own
 * actions (search, add) take the first of the three places, before the bell and the mic, so the
 * row never holds more than Home's does and the name keeps its room at 320dp.
 */
import type { ReactNode, RefObject } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { useTheme } from '@waves/ui';

import type { DashboardHeaderAction } from '@/components/dashboard/DashboardHeader';
import { DashboardScreen, type DashboardListParts } from '@/components/dashboard/DashboardScreen';
import { usePersonalDashboardHeader } from '@/components/personal/PersonalTabHeader';

/**
 * A Personal bar tab on the dashboard shell. `card` rides on the photograph; `children` scroll
 * under it, or `list` draws a virtualised body instead (see `DashboardScreen`).
 */
export function PersonalTabScreen({
  title,
  icon,
  actions,
  card,
  children,
  list,
  overlays,
}: {
  /** The tab's name, on the line under "Personal". */
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  actions?: readonly DashboardHeaderAction[];
  card: (blurTarget: RefObject<View | null>) => ReactNode;
  children?: ReactNode;
  list?: (parts: DashboardListParts) => ReactNode;
  overlays?: ReactNode;
}) {
  const theme = useTheme();
  const head = usePersonalDashboardHeader({ subtitle: title, subtitleIcon: icon, actions });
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
