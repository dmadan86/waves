/**
 * The one header of every Personal tab root (Home, Transactions, Plan, Reports, Money): the space
 * pill ("Personal ⌄", the same switcher the Company header uses) on the left, then the bell, the
 * voice mic and the ⋮ menu. Home goes straight to its period switch; the other tabs pass their
 * `title`, drawn under the pill row. The ⋮ lists everything Personal owns (lib/personalMenu.ts, guarded by a test).
 */

import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { directionalIcon, Row, Text, useTheme } from '@waves/ui';

import type Ionicons from '@expo/vector-icons/Ionicons';

import { CalmIconButton } from '@/components/calm/CalmHeader';
import {
  DashboardHeader,
  useDashboardSwitch,
  type DashboardHeaderAction,
} from '@/components/dashboard/DashboardHeader';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useHeroStatusBar } from '@/components/ScreenHero';
import { SpacePill, SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import { usePersonalUpcoming } from '@/components/personal/PersonalHomeParts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { personalHomeIdentity } from '@/data/personalHomeIdentity';
import { useStrings } from '@/i18n';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { PERSONAL_MENU, type PersonalMenuKey } from '@/lib/personalMenu';
import { hasDue } from '@/lib/personalUpcoming';
import { useProfileForDisplay } from '@/lib/profileCache';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

/** Round buttons before the ⋮, as on Home: the tab's own first, then the bell and the mic. */
const HEADER_BUTTONS = 2;

/**
 * Personal Home's header row and the sheets it opens. `header` goes to `DashboardScreen`'s
 * `header`, `overlays` into its `overlays` (drawn once, outside the scroll).
 */
export function usePersonalDashboardHeader({
  subtitle,
  subtitleIcon,
  actions = [],
}: {
  subtitle: string;
  subtitleIcon: keyof typeof Ionicons.glyphMap;
  /** The tab's own round buttons (search, add); they come before the bell and the mic. */
  actions?: readonly DashboardHeaderAction[];
}): { header: (ink: string, solid: boolean) => ReactNode; overlays: ReactNode } {
  const { t } = useStrings();
  const personal = usePersonalHeader();
  const menu = useOverflowAnchor();
  const [menuOpen, setMenuOpen] = useState(false);
  const spaceSwitch = useDashboardSwitch();
  const profile = useProfileForDisplay();
  const ledger = usePersonalLedger();
  const deviceCurrency = useDefaultCurrency();
  const identity = personalHomeIdentity(
    profile,
    ledger.txns,
    ledger.budgets,
    deviceCurrency,
    t.account.you,
  );
  const fallback: DashboardHeaderAction[] = [
    {
      key: 'bell',
      icon: 'notifications-outline',
      label: personal.bell.label,
      dot: personal.bell.dot,
      onPress: personal.bell.onPress,
    },
    {
      key: 'mic',
      icon: 'mic-outline',
      label: personal.mic.label,
      onPress: personal.mic.onPress,
    },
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
        leading={
          <PersonAvatar
            name={identity.name}
            avatarUrl={profile?.avatar_url}
            size={44}
            accessibilityLabel={t.account.faceSettings}
            onPress={() => router.navigate('/profile?space=personal')}
          />
        }
        title={t.spaces.personal}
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
          items={personal.items}
        />
        <SpaceSwitchSheet
          current="money"
          open={spaceSwitch.open}
          anchorBottom={spaceSwitch.anchorBottom}
          onClose={spaceSwitch.close}
        />
      </>
    ),
  };
}

export function PersonalTabHeader({
  title,
  subtitle,
  actions,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { t } = useStrings();
  const { items, bell, mic } = usePersonalHeader();
  return (
    <TabHeaderBar
      pill={<SpacePill current="money" label={t.spaces.personal} />}
      bell={bell}
      mic={mic}
      items={items}
      title={title}
      subtitle={subtitle}
      actions={actions}
    />
  );
}

/**
 * What every Personal header carries, whichever way it is drawn (this bar on the tabs, the
 * dashboard row on Personal's Home): the ⋮ menu, the bell (dotted while a bill is due) and
 * the mic.
 */
export function usePersonalHeader(): {
  items: OverflowMenuItem[];
  bell: { label: string; dot: boolean; onPress: () => void };
  mic: { label: string; onPress: () => void };
} {
  const { t } = useStrings();
  const ledger = usePersonalLedger();
  const deviceCurrency = useDefaultCurrency();
  const profile = useProfileForDisplay();
  const currency = personalHomeIdentity(
    profile,
    ledger.txns,
    ledger.budgets,
    deviceCurrency,
    t.account.you,
  ).currency;
  const [today] = useState(todayIso);
  const upcoming = usePersonalUpcoming(
    { txns: ledger.txns, recurrings: ledger.recurrings, currency, today },
    3,
  );

  const h = t.personalHome;
  const spec: Record<PersonalMenuKey, Omit<OverflowMenuItem, 'section'>> = {
    vehicles: { icon: 'car-outline', label: t.vehicles.vehicles, route: '/vehicles' },
    kids: { icon: 'school-outline', label: t.kids.kids, route: '/kids' },
    rentals: { icon: 'home-outline', label: h.accRentals, route: '/rentals' },
    investments: { icon: 'trending-up-outline', label: h.accInvestments, route: '/investments' },
    budgets: {
      icon: 'speedometer-outline',
      label: t.comingUp.tileBudgets,
      onPress: () => openPlanning('budgets'),
    },
    loans: {
      icon: 'cash-outline',
      label: t.allActions.tiles.loans,
      onPress: () => openPlanning('loans'),
    },
    calendar: {
      icon: 'calendar-outline',
      label: t.comingUp.seeCalendar,
      route: '/personal/calendar',
    },
    bigBills: { icon: 'receipt-outline', label: t.comingUp.bigTitle, route: '/personal/bigbills' },
    import: {
      icon: 'cloud-upload-outline',
      label: t.ledgerImport.chooser.menu,
      route: '/personal/import',
    },
    claims: { icon: 'briefcase-outline', label: t.claim.title, route: '/personal/claims' },
    categories: {
      icon: 'pricetags-outline',
      label: t.personal.dash.toolCategories,
      route: '/settings/categories?space=personal',
    },
    dates: { icon: 'alarm-outline', label: t.dates.title, route: '/dates' },
    settings: {
      icon: 'settings-outline',
      label: t.account.faceSettings,
      // The bar stays Personal, and Settings opens with the Personal section on top.
      route: '/profile?space=personal',
    },
  };
  const items: OverflowMenuItem[] = PERSONAL_MENU.map(({ key, section }) => ({
    ...spec[key],
    section,
  }));

  return {
    items,
    bell: {
      label: t.personalHome.reminders,
      dot: hasDue(upcoming),
      onPress: () => router.push('/personal/upcoming'),
    },
    mic: {
      label: t.personalHome.moreVoice,
      onPress: () => router.push({ pathname: '/voice', params: { scope: 'personal' } }),
    },
  };
}

/**
 * The bar itself, with no data of its own: a pill (the space), then the bell, the mic and the ⋮.
 * Personal and the household home wear the same one, each passing its own pill, routes and menu.
 */
export function TabHeaderBar({
  pill,
  onBack,
  backLabel,
  bell,
  mic,
  items,
  title,
  subtitle,
  actions,
}: {
  pill: ReactNode;
  /** A household inside a view of itself: a back arrow before the pill. */
  onBack?: () => void;
  backLabel?: string;
  bell: { label: string; dot: boolean; onPress: () => void };
  mic: { label: string; onPress: () => void };
  items: OverflowMenuItem[];
  title?: string;
  /** One muted line under the title. */
  subtitle?: string;
  actions?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const insets = useSafeAreaInsets();
  useHeroStatusBar(theme.scheme === 'dark' ? 'light' : 'dark');
  const [menuOpen, setMenuOpen] = useState(false);
  const dots = useOverflowAnchor();
  return (
    <View
      style={{
        paddingTop: insets.top + theme.spacing.xs,
        paddingBottom: theme.spacing.xs,
        paddingHorizontal: theme.spacing.lg,
        gap: theme.spacing.xs,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        {onBack ? (
          <CalmIconButton
            icon={directionalIcon('arrow-back')}
            label={backLabel ?? t.common.back}
            onPress={onBack}
          />
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>{pill}</View>
        <CalmIconButton
          icon="notifications-outline"
          label={bell.label}
          dot={bell.dot}
          onPress={bell.onPress}
        />
        <CalmIconButton icon="mic-outline" label={mic.label} onPress={mic.onPress} />
        <CalmIconButton
          icon="ellipsis-vertical"
          label={t.group.more}
          buttonRef={dots.ref}
          onPress={() => dots.open(() => setMenuOpen(true))}
        />
      </Row>
      {title || actions ? (
        // The tab's own actions (search, add) sit on the title row, so the pill row keeps its room at 320dp.
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          {title ? (
            <View style={{ flexShrink: 1 }}>
              <Text
                accessibilityRole="header"
                variant="title"
                numberOfLines={1}
                style={{ fontWeight: '800' }}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : (
            <View />
          )}
          <Row style={{ alignItems: 'center' }}>{actions}</Row>
        </Row>
      ) : null}
      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        anchor={dots.anchor}
        items={items}
      />
    </View>
  );
}
