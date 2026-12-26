/**
 * The frame every company-bar screen shares: company header (name switcher, gear for
 * owners), a scrolling body that clears the bar and the add button. Back on a sub-tab goes
 * to Overview, on Overview to Home, so a deep link still lands on a sane stack.
 */

import { useState, type ReactNode, type RefObject } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { NestableScrollContainer } from 'react-native-draggable-flatlist';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen, useTheme } from '@waves/ui';

import { CompanyDashboardScreen } from '@/components/company/dashboard/CompanyDashboardScreen';
import { DashBody, DashHeader, useCompanyCounts } from '@/components/company/dashboard/parts';
import type { DashboardHeaderAction } from '@/components/dashboard/DashboardHeader';
import { useCompanyRefresh } from '@/components/company/useCompanyRefresh';
import type { OverflowMenuItem } from '@/components/OverflowMenu';
import type { CompanyView } from '@/data/companyEntries';
import { fill, plural, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { companyOverviewRoute } from '@/lib/companyTab';
import { router } from '@/lib/navigation';

export function SectionShell({
  groupId,
  view,
  overview = false,
  ownerOnly = false,
  editing = false,
  subtitle,
  header: ownHeader,
  segment,
  menuItems,
  actions,
  tab = false,
  hero,
  card,
  title,
  icon,
  headerActions,
  children,
}: {
  groupId: string;
  view: CompanyView;
  /** True on the Overview tab, whose Back is Home. */
  overview?: boolean;
  /** Budgets & sites: a manager who lands here is sent back to Overview. */
  ownerOnly?: boolean;
  /** Overview edit mode: the body is a scroll container the drag list can auto-scroll. */
  editing?: boolean;
  /** Replaces the default owner line (employee, manager and owner counts). */
  subtitle?: string;
  /** A sub-screen's own header (a plain back + title), instead of the company header. */
  header?: ReactNode;
  /** Team: a fixed segment under the header; children then scroll themselves. `null`: no segment, same fixed body (Tasks). */
  segment?: ReactNode;
  /** Team: the round ••• menu in the header (also drops the back arrow and subtitle). */
  menuItems?: readonly OverflowMenuItem[];
  /** Round buttons before the bell (Team's + add employee). */
  actions?: ReactNode;
  /** A bar tab root (Payments, More): the Team header, no back arrow. */
  tab?: boolean;
  /**
   * Overview: the hero card (the role's figures and actions). With it the Overview wears the
   * dashboard Home and Personal open on; Edit layout keeps the plain frame the drag list needs.
   */
  hero?: (blurTarget: RefObject<View | null>) => ReactNode;
  /**
   * A bar tab root (Team, Payments, Vendors, More): its first card. With it the tab wears the
   * same dashboard as the Overview (owner, 2026-12-12), the card riding on the photo, `title`
   * on the line under the company's name, and `children` scrolling underneath (never a list
   * that scrolls itself).
   */
  card?: (blurTarget: RefObject<View | null>) => ReactNode;
  /** With `card`: the tab's name and glyph, under the company's name. */
  title?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** With `card`: the tab's own round buttons (Team's add), before the bell. */
  headerActions?: readonly DashboardHeaderAction[];
  children: ReactNode;
}) {
  const clearance = useBottomClearance();
  const refresh = useCompanyRefresh();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  // The header photo runs under the status bar; once it scrolls away, back the clock with the page colour.
  const [scrolled, setScrolled] = useState(false);
  const { t, locale } = useStrings();
  const counts = useCompanyCounts();
  const live = view.members.filter((m) => !m.left_at);
  const manager = !view.isOwner && view.isManager;
  const team = live.filter((m) => m.role === 'member' && m.id !== view.me?.id);
  // An employee (or a stale deep link) has no company bar: send them to their own home.
  if (view.ready && (ownerOnly ? !view.isOwner : !view.isAdmin))
    return <Redirect href={`/group/${groupId}`} />;
  if (overview && hero && !editing)
    return (
      <CompanyDashboardScreen
        groupId={groupId}
        view={view}
        overview
        showGear={view.isOwner}
        menuItems={menuItems}
        subtitle={t.company.ovGlance}
        pill={manager ? t.company.manager : undefined}
        hero={hero}
      >
        {children}
      </CompanyDashboardScreen>
    );
  if (card && !overview && !editing)
    return (
      <CompanyDashboardScreen
        groupId={groupId}
        view={view}
        showGear={view.isOwner}
        menuItems={menuItems}
        subtitle={title ?? ''}
        subtitleIcon={icon}
        pill={manager ? t.company.manager : undefined}
        bell
        actions={headerActions}
        hero={card}
      >
        {children}
      </CompanyDashboardScreen>
    );
  const header = ownHeader ?? (
    <DashHeader
      groupId={groupId}
      view={view}
      showGear={view.isOwner}
      menuItems={segment || overview ? menuItems : undefined}
      actions={actions}
      overview={overview}
      tab={tab || !!segment}
      subtitle={
        overview
          ? t.company.ovGlance
          : manager
            ? fill(t.company.teamLine, {
                employees: plural(locale, team.length, t.company.employeeCount),
              })
            : (subtitle ?? counts(live))
      }
      pill={manager ? t.company.manager : undefined}
      onBack={() =>
        overview
          ? router.dismissTo('/')
          : router.replace(companyOverviewRoute(groupId, 'back') as never)
      }
    />
  );
  if (segment !== undefined)
    return (
      <Screen edges={[]}>
        {header}
        <View style={{ paddingHorizontal: theme.spacing.lg }}>{segment}</View>
        <View style={{ flex: 1 }}>{children}</View>
      </Screen>
    );
  const Scroller = editing ? NestableScrollContainer : ScrollView;
  return (
    <Screen edges={[]}>
      <Scroller
        // As in StatusScrollView: the first tap must reach Save while the keyboard is up.
        keyboardShouldPersistTaps="handled"
        refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: clearance + 24 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > insets.top)}
      >
        {header}
        <DashBody>{children}</DashBody>
      </Scroller>
      {scrolled ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: theme.color.bg,
          }}
        />
      ) : null}
    </Screen>
  );
}
