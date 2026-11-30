/**
 * The one header of every Personal tab root (Home, Transactions, Plan, Reports, Money): the space
 * pill ("Personal ⌄", the same switcher the Company header uses) on the left, then the bell, the
 * voice mic and the ⋮ menu. Home goes straight to its period switch; the other tabs pass their
 * `title`, drawn under the pill row. The ⋮ is three rows (Reminders, Import a statement,
 * Settings) so it never has to scroll.
 */

import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { directionalIcon, Row, Text, useTheme } from '@waves/ui';

import { CalmIconButton } from '@/components/calm/CalmHeader';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useHeroStatusBar } from '@/components/ScreenHero';
import { SpacePill } from '@/components/SpaceSwitcher';
import { usePersonalUpcoming } from '@/components/personal/PersonalHomeParts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { personalHomeIdentity } from '@/data/personalHomeIdentity';
import { useStrings } from '@/i18n';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { hasDue } from '@/lib/personalUpcoming';
import { useProfileForDisplay } from '@/lib/profileCache';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

export function PersonalTabHeader({ title, actions }: { title?: string; actions?: ReactNode }) {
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

  const items: OverflowMenuItem[] = [
    { icon: 'alarm-outline', label: t.personalMenu.reminders, route: '/dates', section: 'a' },
    {
      icon: 'document-text-outline',
      label: t.statementImport.title,
      route: '/captures/statement',
      section: 'b',
    },
    {
      icon: 'settings-outline',
      label: t.account.faceSettings,
      // The bar stays Personal, and Settings opens with the Personal section on top.
      route: '/profile?space=personal',
      section: 'c',
    },
  ];

  return (
    <TabHeaderBar
      pill={<SpacePill current="personal" label={t.spaces.personal} />}
      bell={{
        label: t.personalHome.reminders,
        dot: hasDue(upcoming),
        onPress: () => router.push('/personal/upcoming'),
      }}
      mic={{
        label: t.personalHome.moreVoice,
        onPress: () => router.push({ pathname: '/voice', params: { scope: 'personal' } }),
      }}
      items={items}
      title={title}
      actions={actions}
    />
  );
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
            <Text
              accessibilityRole="header"
              variant="title"
              numberOfLines={1}
              style={{ fontWeight: '800', flexShrink: 1 }}
            >
              {title}
            </Text>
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
