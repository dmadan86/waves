/**
 * Home's "Spaces" grid: Personal first, then one tile per group (most recently
 * used first), then a dashed "New space" tile. Pooled groups (couple, family,
 * home) show what is left or the next bill; the rest show where you stand.
 * A new person with nothing yet sees three starter tiles instead.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { hasHouseholdHome, monthOutlook, type PersonalBudget, fallbackCurrency } from '@waves/core';
import { iconSize, Skeleton, Text, useTheme } from '@waves/ui';

import { GroupRow as SpaceRow } from '@/components/home/GroupRow';
import { HomeSpendingCard } from '@/components/home/HomeSpendingCard';
import { CardTitle } from '@/components/personal/PersonalHomeParts';
import { SectionHeader, StandardCard } from '@/components/standard';
import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';
import type { PoolFigure } from '@/data/homeSpaces';
import { useCaptures, type useHomeSummary } from '@/data/hooks';
import { usePersonalWealth } from '@/data/personalWealth';
import { moneyFigures } from '@/lib/homeMoneyTiles';
import type { HomeSnapshot, SnapRow } from '@/lib/homeSnapshot';
import { groupLabel, type GroupRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { homeGroupRows, viewerLeft } from '@/lib/groupSections';
import { plainAmount } from '@/lib/homeToday';
import { familyTileCaption, familyTileHref } from '@/lib/homeTiles';
import { measureAnchor } from '@/lib/measureAnchor';
import { router, switchTab } from '@/lib/navigation';
import { TourTarget } from '@/lib/tour';
import type { MenuAnchor } from '@/components/home/NewGroupMenu';
import { AskCard } from '@/components/personal/AskCard';
import { chooseAskChips } from '@/lib/askChips';
import { personalTxnCategoryLabel } from '@/lib/personalTxnCategoryLabel';
import { useImportedGroupId } from '@/lib/importProgress';
import { useVoiceDefaultSpace, useVoiceNewCount } from '@/lib/voiceSpaceStore';

export function SpacesGrid({
  groups,
  summary,
  viewerId,
  pool,
  ledger,
  hidden,
  personalHidden,
  locale,
  newUser,
  unreadGroups,
  onNewSpace,
  onNewGroup,
  onSnapshot,
  middle,
  stored,
}: {
  groups: readonly GroupRow[];
  summary: ReturnType<typeof useHomeSummary>;
  viewerId: string | null;
  pool: ReadonlyMap<string, PoolFigure>;
  ledger: {
    txns: Parameters<typeof monthOutlook>[0];
    recurrings: Parameters<typeof monthOutlook>[1];
    budgets: readonly PersonalBudget[];
    currency: string;
    today: string;
  };
  hidden: boolean;
  /** The Personal tab's own eye: shuts the Personal tile's figure too. */
  personalHidden: boolean;
  locale: string;
  newUser: boolean;
  unreadGroups: ReadonlySet<string>;
  /** Opens the create / scan / join menu from the button's own position. */
  onNewSpace: (anchor: MenuAnchor | null) => void;
  /** Straight into the new-group form, optionally for one group type. */
  onNewGroup: (type?: string) => void;
  /** Reports the rows as drawn (unmasked), for Home's stored snapshot. */
  onSnapshot?: (personal: SnapRow, groups: SnapRow[]) => void;
  /** Drawn between the money tiles and the groups (Needs your attention). */
  middle?: React.ReactNode;
  /** Draw the Groups rows and Family tile from the stored frame (same layout, no jump). */
  stored?: HomeSnapshot;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const h = t.homeToday;
  const plusRef = useRef<View>(null);
  const pinned = (group: GroupRow): boolean =>
    hasHouseholdHome(group) && !viewerLeft(summary.membersFor(group.id), viewerId);
  // Family spaces are pinned first so a busy trip week never pushes them off Home.
  const { family, groups: recent } = homeGroupRows(
    groups.filter(pinned),
    groups.filter((group) => !pinned(group)),
  );
  const shown = [...family, ...recent];
  const { draftsByGroup, voiceNewCount, env } = useGroupRowEnv();

  // Stored frame with no local ledger yet (reinstall): figures are unknown, not zero.
  const ledgerPending = !!stored && ledger.txns.length === 0;
  const month = ledger.today.slice(0, 7);
  const spent = monthOutlook(
    ledger.txns,
    ledger.recurrings,
    month,
    ledger.currency as never,
    ledger.today,
  ).expense;
  const personalRaw = plainAmount(spent < 0n ? -spent : spent, ledger.currency, locale);
  // The same Ask card as Personal Home, over the personal ledger this dashboard already reads.
  const askChips = useMemo(
    () =>
      chooseAskChips({
        txns: ledger.txns,
        currency: ledger.currency,
        today: ledger.today,
        hasRepeating: ledger.recurrings.length > 0,
      }),
    [ledger.txns, ledger.currency, ledger.today, ledger.recurrings],
  );
  const askCategoryLabel = (id: string | null): string =>
    id === null
      ? t.categories.other
      : (personalTxnCategoryLabel(
          id,
          (k) => t.categories[k as keyof typeof t.categories] ?? null,
        ) ?? id);
  const personalLabel = h.spentMonth;
  const wealth = usePersonalWealth();
  const fig = moneyFigures(ledger.txns, wealth.investments, month, ledger.currency as never);
  const money = (n: bigint): string =>
    hidden || personalHidden ? BALANCE_MASK : plainAmount(n < 0n ? -n : n, ledger.currency, locale);

  const rowsJson = onSnapshot
    ? JSON.stringify([
        {
          key: 'personal',
          title: h.myMoney,
          memberLabel: '',
          icon: 'wallet-outline',
          amountText: personalRaw,
          directionLabel: personalLabel,
          href: '/(tabs)/me',
        } satisfies SnapRow,
        shown.map((group) => {
          const { tagTone, ...row } = buildGroupRow({
            group,
            summary,
            viewerId,
            figure: pool.get(group.id),
            drafts: draftsByGroup.get(group.id) ?? 0,
            locale,
            t,
            env,
          });
          return { ...row, family: pinned(group) };
        }),
      ])
    : null;
  useEffect(() => {
    if (!rowsJson || newUser) return;
    const [personal, rows] = JSON.parse(rowsJson) as [SnapRow, SnapRow[]];
    onSnapshot?.(personal, rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the rows' content
  }, [rowsJson, newUser]);

  const starter = (
    tint: 'lilac' | 'sky' | 'peach',
    icon: keyof typeof Ionicons.glyphMap,
    name: string,
    sub: string,
    onPress: () => void,
  ) => (
    <SpaceRow
      key={name}
      icon={icon}
      iconColor={theme.tint[tint].ink}
      title={name}
      memberLabel={sub}
      amountText=""
      directionLabel=""
      locale={locale}
      divider={false}
      onPress={onPress}
    />
  );

  const card = {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    overflow: 'hidden',
  } as const;
  const groupRows = (list: readonly GroupRow[]) =>
    stored
      ? stored.groups.map((row, index) => (
          <GroupRowView
            key={row.key}
            row={row}
            locale={locale}
            hidden={hidden}
            divider={index > 0}
            tagTone={row.isDemo ? 'warning' : 'brand'}
          />
        ))
      : list.map((group, index) => (
          <GroupSpaceRow
            key={group.id}
            group={group}
            summary={summary}
            viewerId={viewerId}
            figure={pool.get(group.id)}
            drafts={draftsByGroup.get(group.id) ?? 0}
            locale={locale}
            hidden={hidden}
            divider={index > 0}
            unread={unreadGroups.has(group.id) || voiceNewCount(group.id) > 0}
            env={env}
          />
        ));
  const plus = (
    <TourTarget id="addGroup">
      <Pressable
        ref={plusRef}
        accessibilityRole="button"
        accessibilityLabel={h.addSpace}
        onPress={() => measureAnchor(plusRef, onNewSpace)}
        hitSlop={8}
        style={({ pressed }) => ({
          width: 28,
          height: 28,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Ionicons name="add" size={iconSize.md} color={theme.color.brand} />
      </Pressable>
    </TourTarget>
  );
  // Family has its own tile beside My money; its rows still lead the Groups list.
  const sections = [{ title: h.spaces, rows: shown }];
  // shortcut: several family spaces show the first one's figure; the tile opens the list.
  const storedFamily = stored?.groups.filter((row) => row.family) ?? [];
  const familyIds = stored ? storedFamily.map((row) => row.key) : family.map((g) => g.id);
  const familyCurrency = stored ? storedFamily[0]?.currency : family[0]?.default_currency;
  const familyBalance = familyIds.length
    ? familyTileCaption(
        stored ? BigInt(storedFamily[0]!.balance ?? '0') : summary.balanceFor(family[0]!.id),
      )
    : null;
  const familyAmount = familyBalance
    ? plainAmount(familyBalance.amount, familyCurrency ?? fallbackCurrency(), locale)
    : '';
  const familyLabel = familyBalance
    ? familyBalance.kind === 'owed'
      ? t.group.rowOwed
      : familyBalance.kind === 'owe'
        ? t.group.rowYouOwe
        : t.group.rowSettled
    : '';
  const familyHref = familyTileHref(familyIds);

  return (
    <View style={{ gap: theme.spacing.lg }}>
      {newUser ? null : (
        <>
          <HomeSpendingCard
            txns={ledger.txns}
            budgets={ledger.budgets}
            month={month}
            currency={ledger.currency}
            spent={spent}
            hidden={hidden || personalHidden}
            locale={locale}
            loading={ledgerPending}
          />
          <AskCard today={ledger.today} chips={askChips} categoryLabel={askCategoryLabel} />
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader
              title={h.myMoney}
              action={{ label: t.people.viewDetails, onPress: () => switchTab('/(tabs)/me') }}
            />
            <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
              <MoneyTile
                icon="wallet-outline"
                tint="brand"
                title={h.savings}
                amount={fig.savedThisMonth === null ? null : money(fig.savedThisMonth)}
                label={h.savedMonth}
                loading={ledgerPending}
                onPress={() => router.push('/personal/setup')}
              />
              <MoneyTile
                icon="stats-chart-outline"
                tint="lilac"
                title={h.toolInvestments}
                amount={fig.invested ? money(fig.invested.value) : null}
                label={h.valueNow}
                trend={fig.invested?.gainPercent ?? null}
                loading={ledgerPending}
                onPress={() => router.push(fig.invested ? '/investments' : '/investments/add')}
              />
              <MoneyTile
                icon="cash-outline"
                tint="warning"
                title={h.cash}
                amount={fig.cashSpent === null ? null : money(fig.cashSpent)}
                label={h.spentMonth}
                loading={ledgerPending}
                onPress={() =>
                  router.push({ pathname: '/personal/entry', params: { kind: 'expense' } } as never)
                }
              />
            </View>
            <View>
              {familyBalance && familyHref ? (
                <FamilyTile
                  icon="people-outline"
                  tint="lilac"
                  title={h.family}
                  amount={hidden ? BALANCE_MASK : familyAmount}
                  label={familyLabel}
                  tone={
                    familyBalance.kind === 'owe'
                      ? 'negative'
                      : familyBalance.kind === 'owed'
                        ? 'brand'
                        : 'ink'
                  }
                  onPress={() => router.push(familyHref as never)}
                />
              ) : null}
            </View>
          </View>
        </>
      )}
      {newUser ? null : middle}
      {newUser ? (
        <View style={{ gap: theme.spacing.sm }}>
          <CardTitle title={h.spaces}>{plus}</CardTitle>
          <View style={card}>
            {starter('lilac', 'wallet-outline', h.startMine, h.startMineSub, () =>
              router.push('/personal/setup'),
            )}
            {starter('sky', 'people-outline', h.startSplit, h.startSplitSub, () => onNewGroup())}
            {starter('peach', 'home-outline', h.startHome, h.startHomeSub, () =>
              onNewGroup('couple'),
            )}
          </View>
        </View>
      ) : (
        sections.map((section, index) => (
          <View key={section.title} style={{ gap: theme.spacing.sm }}>
            {index === 0 ? (
              <CardTitle
                title={section.title}
                action={h.seeAll}
                onAction={() => router.navigate('/groups')}
              >
                {plus}
              </CardTitle>
            ) : (
              <CardTitle title={section.title} />
            )}
            <View style={card}>{groupRows(section.rows)}</View>
          </View>
        ))
      )}
    </View>
  );
}

/**
 * One of My money's three compact tiles (Savings, Investments, Cash): icon,
 * title, figure, caption. With no data it is a quiet "Add" instead of a zero.
 */
function MoneyTile({
  icon,
  tint,
  title,
  amount,
  label,
  trend = null,
  loading = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: 'brand' | 'lilac' | 'warning';
  title: string;
  /** null: nothing recorded yet. */
  amount: string | null;
  label: string;
  /** Percent change, drawn only when known. */
  trend?: number | null;
  /** The ledger is not read yet: placeholder instead of a figure or the add prompt. */
  loading?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const ink = tint === 'lilac' ? theme.tint.lilac.ink : theme.color[tint];
  const soft = tint === 'lilac' ? theme.tint.lilac.bg : theme.color[`${tint}Soft` as 'brandSoft'];
  const up = trend !== null && trend >= 0;
  const trendColor = up ? theme.color.positive : theme.color.negative;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        amount === null ? `${title}, ${t.homeToday.addTile}` : `${title}, ${amount} ${label}`
      }
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })}
    >
      <StandardCard
        style={{
          flex: 1,
          backgroundColor: soft,
          borderColor: soft,
          padding: theme.spacing.sm + 2,
          gap: 4,
        }}
      >
        <Ionicons name={icon} size={iconSize.md} color={ink} />
        <Text variant="caption" numberOfLines={1} style={{ fontWeight: '600' }}>
          {title}
        </Text>
        {loading ? (
          <View style={{ gap: 4, paddingVertical: 2 }}>
            <Skeleton width="70%" height={18} />
            <Skeleton width="50%" height={10} />
          </View>
        ) : amount === null ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {`+ ${t.homeToday.addTile}`}
          </Text>
        ) : (
          <>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={{ fontSize: 17, lineHeight: 22, fontWeight: '800' }}
            >
              {amount}
            </Text>
            {trend !== null ? (
              <Text variant="micro" numberOfLines={1} style={{ color: trendColor }}>
                {`${up ? '↗ +' : '↘ '}${trend}%`}
              </Text>
            ) : (
              <Text variant="micro" tone="muted" numberOfLines={1}>
                {label}
              </Text>
            )}
          </>
        )}
      </StandardCard>
    </Pressable>
  );
}

/** Home's Family tile: a full-width tinted row under the My money tiles. */
function FamilyTile({
  icon,
  tint,
  title,
  amount,
  label,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: 'brand' | 'lilac';
  title: string;
  amount: string;
  label: string;
  tone: 'negative' | 'brand' | 'ink';
  onPress: () => void;
}) {
  const theme = useTheme();
  const ink = tint === 'brand' ? theme.color.brand : theme.tint.lilac.ink;
  const soft = tint === 'brand' ? theme.color.brandSoft : theme.tint.lilac.bg;
  const amountColor =
    tone === 'negative'
      ? theme.color.negative
      : tone === 'brand'
        ? theme.color.brand
        : theme.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${amount} ${label}`}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <StandardCard style={{ backgroundColor: soft, borderColor: soft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.surface,
            }}
          >
            <Ionicons name={icon} size={iconSize.md} color={ink} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="subheading" numberOfLines={1}>
              {title}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={{ color: amountColor, fontSize: 20, lineHeight: 25, fontWeight: '800' }}
            >
              {amount}
            </Text>
            <Text
              variant="caption"
              tone="muted"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {label}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.textMuted} />
        </View>
      </StandardCard>
    </Pressable>
  );
}

/** The facts about "now" a group row shares across the list. */
export type GroupRowEnv = {
  nowMs: number;
  voiceDefaultId: string | null;
  justAddedId: string | null;
};

/** Drafts waiting per group, and the rest of what a group row reads from outside. */
export function useGroupRowEnv(): {
  draftsByGroup: ReadonlyMap<string, number>;
  voiceNewCount: (groupId: string) => number;
  env: GroupRowEnv;
} {
  const [nowMs] = useState(() => Date.now());
  const captures = useCaptures();
  const justAddedId = useImportedGroupId();
  const voiceNewCount = useVoiceNewCount();
  const { defaultId: voiceDefaultId } = useVoiceDefaultSpace();
  const draftsByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const capture of captures.data) {
      if (capture.target_group_id) {
        counts.set(capture.target_group_id, (counts.get(capture.target_group_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [captures.data]);
  return { draftsByGroup, voiceNewCount, env: { nowMs, voiceDefaultId, justAddedId } };
}

/** One group as Home's Groups list draws it — shared with the All groups screen. */
export function buildGroupRow({
  group,
  summary,
  viewerId,
  figure,
  drafts,
  locale,
  t,
  env: { nowMs, voiceDefaultId },
}: {
  group: GroupRow;
  summary: ReturnType<typeof useHomeSummary>;
  viewerId: string | null;
  figure: PoolFigure | undefined;
  drafts: number;
  locale: string;
  t: ReturnType<typeof useStrings>['t'];
  env: GroupRowEnv;
}): SnapRow & { tagTone: 'warning' | 'brand' } {
  const h = t.homeToday;
  {
    const balance = summary.balanceFor(group.id);
    let amountText: string;
    let directionLabel: string;
    if (figure) {
      if (figure.left !== null) {
        amountText = plainAmount(
          figure.left < 0n ? -figure.left : figure.left,
          figure.currency,
          locale,
        );
        directionLabel = h.leftPool;
      } else if (figure.nextBill) {
        amountText = plainAmount(figure.nextBill.amount, figure.currency, locale);
        directionLabel = fill(h.billDue, {
          date: new Date(`${figure.nextBill.date}T12:00:00`).toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
          }),
        });
      } else {
        amountText = plainAmount(
          figure.spent < 0n ? -figure.spent : figure.spent,
          figure.currency,
          locale,
        );
        directionLabel = h.spentPool;
      }
    } else {
      amountText = plainAmount(
        balance < 0n ? -balance : balance,
        group.default_currency ?? fallbackCurrency(),
        locale,
      );
      directionLabel =
        balance === 0n ? t.group.rowSettled : balance > 0n ? t.group.rowOwed : t.group.rowYouOwe;
    }
    const isNew = nowMs - Date.parse(group.created_at) < 2 * 24 * 60 * 60 * 1000;
    const tag = group.isDemo
      ? t.demo.badge
      : group.id === voiceDefaultId
        ? t.spaces.defaultTag
        : isNew
          ? t.tagNew
          : null;
    return {
      key: group.id,
      title: groupLabel(group, summary.membersFor(group.id), viewerId),
      memberLabel: plural(locale, summary.memberCountFor(group.id), t.memberCount),
      draftLabel: drafts ? plural(locale, drafts, t.draftCount) : null,
      coverEmoji: group.cover_emoji,
      coverColor: group.cover_color,
      groupType: group.type,
      eventTemplate: group.event_template,
      customTag: group.custom_tag,
      balance: balance.toString(),
      currency: group.default_currency ?? fallbackCurrency(),
      statusLabel: balance === 0n ? t.allSettled : balance > 0n ? t.youAreOwed : t.youOwe,
      directionLabel,
      amountText,
      tone: figure ? 'ink' : balance > 0n ? 'positive' : balance < 0n ? 'negative' : 'muted',
      pendingLabel: summary.hasPending(group.id) ? t.pendingConfirmation : null,
      tag,
      tagTone: group.isDemo ? 'warning' : 'brand',
      isDemo: group.isDemo === true,
    };
  }
}

/** One group row from its view model: live (`GroupSpaceRow`) or from the snapshot. */
export function GroupRowView({
  row,
  locale,
  hidden,
  divider,
  unread = false,
  tagTone = 'brand',
  enter = false,
  pendingBalance = false,
}: {
  row: SnapRow;
  locale: string;
  hidden: boolean;
  divider: boolean;
  unread?: boolean;
  tagTone?: 'warning' | 'brand';
  enter?: boolean;
  pendingBalance?: boolean;
}) {
  return (
    <SpaceRow
      title={row.title}
      memberLabel={row.memberLabel}
      draftLabel={row.draftLabel}
      coverEmoji={row.coverEmoji}
      coverColor={row.coverColor}
      groupType={row.groupType}
      eventTemplate={row.eventTemplate}
      customTag={row.customTag}
      balance={row.balance === undefined ? undefined : BigInt(row.balance)}
      currency={row.currency}
      locale={locale}
      statusLabel={row.statusLabel}
      directionLabel={row.directionLabel}
      amountText={row.amountText}
      tone={row.tone}
      icon={row.icon as never}
      pendingLabel={row.pendingLabel}
      tag={row.tag}
      tagTone={tagTone}
      isDemo={row.isDemo}
      divider={divider}
      hidden={hidden}
      pendingBalance={pendingBalance}
      enter={enter}
      unread={unread}
      onPress={() => router.push((row.href ?? `/group/${row.key}`) as never)}
    />
  );
}

/** One group as Home's Groups list draws it — shared with the All groups screen. */
export function GroupSpaceRow({
  group,
  summary,
  viewerId,
  figure,
  drafts,
  locale,
  hidden,
  divider,
  unread,
  env,
}: {
  group: GroupRow;
  summary: ReturnType<typeof useHomeSummary>;
  viewerId: string | null;
  figure: PoolFigure | undefined;
  drafts: number;
  locale: string;
  hidden: boolean;
  divider: boolean;
  unread: boolean;
  env: GroupRowEnv;
}) {
  const { t } = useStrings();
  const { tagTone, ...row } = buildGroupRow({
    group,
    summary,
    viewerId,
    figure,
    drafts,
    locale,
    t,
    env,
  });
  return (
    <GroupRowView
      row={row}
      locale={locale}
      hidden={hidden}
      divider={divider}
      unread={unread}
      tagTone={tagTone}
      enter={group.id === env.justAddedId}
      pendingBalance={group.id === env.justAddedId && !summary.hasLedger(group.id)}
    />
  );
}
