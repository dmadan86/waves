/**
 * The one dashboard shell. Home, Personal's Home and a company's Overview open on it:
 * Home's photograph behind a fixed header row, the glass hero card riding up over its
 * foot, and the body scrolling underneath. Pull to refresh flushes the sync, as on Home.
 *
 *   header    the row's content (a `DashboardHeader`), drawn white over the photo and
 *             again in theme ink once the page scrolls; see `ScenicScreen`
 *   card      the hero (`HomeBalanceCard` with its own figures and `DashboardActions`)
 *   children  the sections, in the padded column under the card
 *   overlays  sheets and menus, drawn over the screen but outside the scroll
 *   list      instead of children: a tab whose body is a virtualised list (Personal's
 *             Transactions) draws it here, putting `top` at the head of its content and
 *             handing it `onScroll` and the same pull-to-refresh
 *
 * It wears the scenic tokens itself, so a dashboard looks the same whichever theme the
 * route around it uses (company and Personal screens are otherwise calm).
 */
import type { ReactElement, ReactNode, RefObject } from 'react';
import {
  RefreshControl,
  View,
  type RefreshControlProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { Screen, ScenicTheme, useTheme } from '@waves/ui';

import { ScenicScreen } from '@/components/hero/ScenicScreen';
import { HomeHeroBackground } from '@/components/home/HomeHeroBackground';
import { useHomeHero } from '@/lib/useHomeHero';
import { usePullRefresh } from '@/lib/pullRefresh';

export function DashboardScreen(props: DashboardScreenProps) {
  return (
    <ScenicTheme>
      <DashboardShell {...props} />
    </ScenicTheme>
  );
}

interface DashboardScreenProps {
  header: (ink: string, solid: boolean) => ReactNode;
  card: (blurTarget: RefObject<View | null>) => ReactNode;
  children?: ReactNode;
  overlays?: ReactNode;
  /** Draw nothing but the overlays (Home while the first-run space is decided). */
  hidden?: boolean;
  /** Room under the last section beyond the tab bar's clearance (a floating add button). */
  extraBottom?: number;
  /** A list body instead of `children` (see the file comment); draw it on `AnimatedFlashList`. */
  list?: (parts: DashboardListParts) => ReactNode;
}

export interface DashboardListParts {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The header's room, then the card: the head of the list's content. */
  top: ReactNode;
  keyboardShouldPersistTaps: 'always' | 'never' | 'handled';
  /** The dashboard's pull to refresh, for the list's `refreshControl`. */
  refreshControl: ReactElement<RefreshControlProps>;
}

function DashboardShell({
  header,
  card,
  children,
  overlays,
  hidden = false,
  extraBottom = 0,
  list,
}: DashboardScreenProps) {
  const theme = useTheme();
  const pull = usePullRefresh();
  // Which photograph: the clock's (and region's), or the one picked on the Background screen.
  const hero = useHomeHero();
  const refreshControl = (
    <RefreshControl
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
      tintColor={theme.color.brand}
    />
  );
  return (
    <Screen edges={[]}>
      {hidden ? null : (
        <ScenicScreen
          background={(g) => <HomeHeroBackground hero={hero} {...g} />}
          refreshControl={refreshControl}
          list={list ? (parts) => list({ ...parts, refreshControl }) : undefined}
          header={header}
          card={card}
          bodyStyle={extraBottom > 0 ? { paddingBottom: extraBottom } : undefined}
        >
          {children}
        </ScenicScreen>
      )}
      {overlays}
    </Screen>
  );
}
