/**
 * The "Me" tab — the private personal-finance ledger (A48).
 *
 * A person's own money, nothing shared, local-first from the mirror: every
 * figure is computed on the device. It opens on Home's dashboard (owner, 2026-12-10):
 * the same photo header, glass hero card and action row, with Personal's own figures
 * (spent this month, income, what is left, bills due this week) and Personal's Today
 * sections underneath. Before any entry, rule, loan or budget
 * exists the tab is a first run instead (`PersonalFirstRun`), because a
 * dashboard of zeroes asks for work without saying what the work is for.
 *
 * Opening the tab also posts any auto-recurring entries that have come due since
 * it was last open (idempotent — see `postDueRecurring`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { View } from 'react-native';

import { useTheme } from '@waves/ui';

import { DashboardActions } from '@/components/dashboard/DashboardActions';
import { DashboardHeader, useDashboardSwitch } from '@/components/dashboard/DashboardHeader';
import { DashboardScreen } from '@/components/dashboard/DashboardScreen';
import { DashboardStats } from '@/components/dashboard/DashboardStats';
import { HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { OverflowMenu } from '@/components/OverflowMenu';
import { PersonAvatar } from '@/components/PersonAvatar';
import { SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import { PersonalToday } from '@/components/personal/PersonalToday';
import { MINUS } from '@/components/personal/TxnRow';
import { useWealthMoney } from '@/components/wealth/parts';
import { ResumeVehicleMoves } from '@/components/wealth/ResumeVehicleMoves';
import { useVehicleReminders } from '@/lib/vehicleReminders';
import { useKidReminders } from '@/lib/kidReminders';
import { useWealthReminders } from '@/lib/wealthReminders';
import { PersonalIntro } from '@/components/PersonalIntro';
import { PrivacyPill } from '@/components/personal/PersonalHomeParts';
import { usePersonalHeader } from '@/components/personal/PersonalTabHeader';
import {
  onPersonalIntroDismissed,
  personalIntroSeen,
  rememberPersonalIntroSeen,
} from '@/lib/onboardingSeen';
import { SignInWall } from '@/components/SignInWall';
import {
  postDueRecurring,
  todayIso,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { usePersonalWealth } from '@/data/personalWealth';
import { personalHomeIdentity } from '@/data/personalHomeIdentity';
import { useProfileForDisplay } from '@/lib/profileCache';
import { useDefaultCurrency } from '@/lib/currency';
import { useAuth, useViewerId } from '@/lib/auth';
import { usePersonalAmountsHidden } from '@/lib/amountsHidden';
import { WEEK_START } from '@/lib/calendarGrid';
import { DUE_HORIZON_DAYS, dueSummary, personalHeroFigures } from '@/lib/dashboardFigures';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { billRows } from '@/lib/personalUpcoming';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { useSync } from '@/sync';
import { plural, useStrings } from '@/i18n';

/**
 * The account wall stands outside the ledger, not inside it: a guest session
 * cannot be signed back into, so a year of private spending kept under one is a
 * promise the app cannot keep (`components/SignInWall`). Outside, because
 * everything below reads the mirror and raises the biometric prompt on mount,
 * and neither should happen on the way to turning somebody away.
 */
export default function MeScreen() {
  const { isGuest } = useAuth();
  if (isGuest) return <SignInWall area="personal" />;
  return <MeLedger />;
}

function MeLedger() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { profile } = useAuth();
  const deviceCurrency = useDefaultCurrency();
  const { hydrated } = useSync();
  // Name and currency survive an offline cold start (display only).
  const displayProfile = useProfileForDisplay();
  const ledger = usePersonalLedger();
  const identity = personalHomeIdentity(
    displayProfile,
    ledger.txns,
    ledger.budgets,
    deviceCurrency,
    t.account.you,
  );
  const dc = identity.currency;
  const upsert = useUpsertPersonalRecord();
  // The eye on the summary card: masks every figure on it (and the three
  // tiles beneath it), the same privacy the dashboard's own eye gives Home.

  // Read the clock once, off render (the React Compiler forbids it inline).
  const [today] = useState(() => todayIso());

  // Post due auto-recurring entries once the mirror has hydrated from disk and
  // there are recurring rules to act on. Gating on `hydrated` (not the raw mount)
  // means we never latch against a still-loading, empty ledger; gating on
  // local hydration — not a network round-trip — keeps it working offline, which
  // is the whole point of the local-first ledger. `posted` is set only after the
  // catch-up resolves and cleared on failure, so a transient write error can
  // retry on a later run rather than being swallowed for the session. Even a
  // double-fire is harmless: occurrence ids are deterministic
  // (recurringOccurrenceId), so a repeat upserts the same rows, never a dupe.
  // Always keyed on `today`, never the browsed month.
  const wealth = usePersonalWealth();
  const posted = useRef(false);
  const ready = hydrated && ledger.recurrings.length > 0;
  useEffect(() => {
    if (posted.current || !ready) return;
    posted.current = true;
    postDueRecurring(ledger, today, (input) => upsert.mutateAsync(input), wealth.tenancies).catch(
      () => {
        posted.current = false;
      },
    );
    // Keyed on readiness only; `ledger`/`today`/`upsert` are read at fire time
    // and the ref makes it one-shot per successful run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useWealthReminders();
  useVehicleReminders();
  useKidReminders();

  // The tab's own intro, once per account, once they are in.
  // Keyed on the session's user rather than the profile, which can arrive late
  // or not at all; and held as *which* account it is open for, so a switch to
  // another account never carries the first one's open intro across.
  const ownerId = useViewerId();
  const [introFor, setIntroFor] = useState<string | null>(null);
  const introOpen = introFor !== null && introFor === ownerId;
  useEffect(() => {
    if (!ownerId) return;
    let live = true;
    void personalIntroSeen(ownerId).then((seen) => {
      if (live && !seen) setIntroFor(ownerId);
    });
    return () => {
      live = false;
    };
  }, [ownerId]);
  // Setup started (it sits above this tab): never open the tour on top of it.
  useEffect(() => onPersonalIntroDismissed(() => setIntroFor(null)), []);
  const closeIntro = useCallback(() => {
    setIntroFor(null);
    if (ownerId) void rememberPersonalIntroSeen(ownerId);
  }, [ownerId]);

  // The intro stays at the same place in the tree whichever branch shows: when
  // the first sync turns a loading tab blank, unmounting a visible Modal on
  // Android left an orphaned window on screen that no tap could close.
  const intro = <PersonalIntro visible={introOpen} onDone={closeIntro} />;
  // The dashboard: Home's header, hero and actions, with Personal's own figures.
  const header = usePersonalHeader();
  const menu = useOverflowAnchor();
  const [menuOpen, setMenuOpen] = useState(false);
  const spaceSwitch = useDashboardSwitch();
  const { hidden, ready: hiddenReady, toggle: toggleHidden } = usePersonalAmountsHidden();
  const fmt = useWealthMoney();
  const figures = personalHeroFigures({
    txns: ledger.txns,
    budgets: ledger.budgets,
    currency: dc,
    today,
    weekStart: WEEK_START,
  });
  const dues = dueSummary(
    billRows(ledger.txns, ledger.recurrings, dc, today, DUE_HORIZON_DAYS),
    dc,
  );
  const net = figures.net;
  const masked = hidden || !hiddenReady;

  return (
    <DashboardScreen
      extraBottom={theme.spacing.lg}
      overlays={
        <>
          <ResumeVehicleMoves />
          <OverflowMenu
            visible={menuOpen}
            onClose={() => setMenuOpen(false)}
            anchor={menu.anchor}
            items={header.items}
          />
          <SpaceSwitchSheet
            current="money"
            open={spaceSwitch.open}
            anchorBottom={spaceSwitch.anchorBottom}
            onClose={spaceSwitch.close}
          />
          {intro}
        </>
      }
      header={(ink, solid) => (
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
          subtitleIcon="lock-closed-outline"
          subtitle={t.dashboard.personalSubtitle}
          actions={[
            {
              key: 'bell',
              icon: 'notifications-outline',
              label: header.bell.label,
              dot: header.bell.dot,
              onPress: header.bell.onPress,
            },
            {
              key: 'mic',
              icon: 'mic-outline',
              label: header.mic.label,
              onPress: header.mic.onPress,
            },
            {
              key: 'more',
              icon: 'ellipsis-vertical',
              label: t.group.more,
              buttonRef: menu.ref,
              onPress: () => menu.open(() => setMenuOpen(true)),
            },
          ]}
        />
      )}
      card={(sceneRef) => (
        <HomeBalanceCard
          net={0n}
          owed={0n}
          owing={0n}
          owedGroups={0}
          owingGroups={0}
          label={t.period.spentMonth}
          amountText={fmt(figures.spent, dc)}
          currency={dc}
          locale={locale}
          hidden={masked}
          onToggleHide={toggleHidden}
          settling={false}
          loading={!hydrated || !hiddenReady}
          blurTarget={sceneRef}
          sides={
            <DashboardStats
              hidden={masked}
              loading={!hydrated}
              items={[
                {
                  key: 'income',
                  icon: 'arrow-down',
                  tone: 'positive',
                  label: t.period.income,
                  value: fmt(figures.income, dc),
                  onPress: () =>
                    router.push({ pathname: '/personal/transactions', params: { kind: 'income' } }),
                },
                {
                  key: 'net',
                  icon: 'wallet-outline',
                  tone: net !== null && net < 0n ? 'negative' : 'brand',
                  label: t.period.saved,
                  // No income recorded: no claim either way.
                  value: net === null ? '—' : net < 0n ? `${MINUS}${fmt(-net, dc)}` : fmt(net, dc),
                  negativeValue: net !== null && net < 0n,
                  onPress: () => router.push('/personal/spending'),
                },
                {
                  key: 'due',
                  icon: 'calendar-outline',
                  tone: dues.overdue ? 'negative' : 'warning',
                  label: t.dashboard.dueWeek,
                  value: fmt(dues.total, dc),
                  detail: dues.count > 0 ? plural(locale, dues.count, t.dashboard.dueCount) : null,
                  onPress: () => router.push('/personal/upcoming'),
                },
              ]}
            />
          }
          footer={
            <DashboardActions
              items={[
                {
                  key: 'income',
                  label: t.period.income,
                  icon: 'trending-up-outline',
                  onPress: () =>
                    router.push({ pathname: '/personal/entry', params: { kind: 'income' } }),
                },
                {
                  key: 'history',
                  label: t.dashboard.history,
                  icon: 'list-outline',
                  onPress: () => router.push('/personal/transactions'),
                },
                {
                  key: 'plan',
                  label: t.dashboard.plan,
                  icon: 'speedometer-outline',
                  onPress: () => openPlanning('budgets'),
                },
                {
                  key: 'ask',
                  label: t.dashboard.ask,
                  icon: 'chatbubble-ellipses-outline',
                  onPress: () => router.push('/personal/ask'),
                },
                // Rightmost, under the thumb, filled: the one reached for most.
                {
                  key: 'add',
                  label: t.personal.addExpense,
                  icon: 'add',
                  primary: true,
                  onPress: () =>
                    router.push({ pathname: '/personal/entry', params: { kind: 'expense' } }),
                },
              ]}
            />
          }
        />
      )}
    >
      <View style={{ paddingTop: theme.spacing.sm, gap: theme.spacing.md }}>
        <PersonalToday today={today} currency={dc} bare />
        <PrivacyFooterPill />
      </View>
    </DashboardScreen>
  );
}

/**
 * The same reassurance as `PrivateNote`, but said once at the foot of the
 * dashboard proper as a lavender strip rather than a quiet caption — closer
 * to a pressable fact than a footnote. Opens the backup screen, which is the
 * one place that actually explains what "not shared" means for this ledger
 * (where its backup lives and whose key locks it); where that door does not
 * make sense (the first run, with nothing backed up yet) the plain
 * `PrivateNote` is still the right weight.
 */
function PrivacyFooterPill() {
  const { t } = useStrings();
  return (
    <PrivacyPill label={t.personal.privateNote} onPress={() => router.push('/settings/backup')} />
  );
}
