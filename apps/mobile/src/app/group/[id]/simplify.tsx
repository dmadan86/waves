import { useCallback, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, Share, View } from 'react-native';

import {
  Badge,
  EmptyState,
  IconButton,
  iconSize,
  MoneyText,
  Row,
  Screen,
  SectionHeader,
  Text,
  useTheme,
  useTabBarClearance,
} from '@waves/ui';

import {
  BalanceDirection,
  formatParts,
  simplifyItems,
  SimplifySide,
  type CurrencyCode,
  type SimplifyItem,
} from '@waves/core';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { LIST_TILE, ListItem, PlainHeader } from '@/components/standard';
import { SharedPlanCard, PLAN_CARD_WIDTH } from '@/components/invite/SharedPlanCard';
import { ensureGroupJoinToken, groupJoinLink } from '@/data/api';
import { isDemoGroupId } from '@/demo/ids';
import { shareInviteCard } from '@/lib/shareInviteCard';
import { recapCategoryLabel, tripRecap } from '@/lib/tripRecap';
import { rowPosition, transferLabel } from '@/lib/settleRowLabels';
import { withScenicGroup } from '@/components/ScenicScope';
import { familyLabel, familyTransfers, hasFamilies } from '@/lib/families';
import { useFlagEnabled } from '@/lib/flags';
import { memberLookup, useGhostMergePersonIds, useGroup, useGroupLedger } from '@/data/hooks';
import { useBlockedUsers } from '@/data/blocked';
import { personKeyOf } from '@/data/peopleBalances';
import { groupLabel, isBlockedMember, isGhost, isViewer, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';
import { memberNameById } from '@/lib/memberName';
import { PersonAvatar } from '@/components/PersonAvatar';

/**
 * One proposed payment.
 *
 * The row used to carry both people's avatars, an arrow between them, *and* the
 * sentence naming them — three sayings of one fact competing for the width of a
 * phone. The sentence lost every time: every row on a real group read "Renny
 * pays .Rvs …", which is the one thing this screen exists to tell you. So the
 * pair of avatars is gone and the sentence is what survives: one avatar for the
 * person the row is about, the words in full over two lines if they need them,
 * and never an ellipsis through somebody's name.
 *
 * The amount is coloured only when the reader is on the row — red when they are
 * handing it over, the owed-to-you blue when they are receiving it. A payment
 * between two other people belongs to neither of them from here, so it stays
 * the neutral ink an expense total wears.
 */
function TransferRow({
  sentence,
  avatarName,
  member,
  ghost,
  amount,
  currency,
  locale,
  direction,
  position,
  onPress,
  openHint,
}: {
  sentence: string;
  avatarName: string;
  member?: MemberRow;
  ghost: boolean;
  amount: bigint;
  currency: CurrencyCode;
  locale: string;
  /** Set only on the reader's own rows; null leaves the amount neutral. */
  direction: BalanceDirection | null;
  position: 'first' | 'middle' | 'last' | 'only';
  onPress?: () => void;
  openHint: string;
}) {
  return (
    <ListItem
      position={position}
      leading={<PersonAvatar name={avatarName} member={member} ghost={ghost} size={LIST_TILE} />}
      title={sentence}
      titleLines={2}
      amount={
        <MoneyText
          amount={amount}
          currency={currency}
          locale={locale}
          mode={direction === null ? 'plain' : 'balance'}
          direction={direction ?? undefined}
        />
      }
      chevron={Boolean(onPress)}
      onPress={onPress}
      // One control groups its text, so the label says the sentence, then the amount in words.
      accessibilityLabel={transferLabel(sentence, amount, currency, locale)}
      accessibilityHint={onPress ? openHint : undefined}
    />
  );
}

function SimplifyScreen() {
  const theme = useTheme();
  // `useTabBarClearance`, not `useScreenClearance`: the app's bottom bar is
  // rendered once at the root and stays over pushed screens too, and this route
  // is not one of the few it hides on (`TAB_BAR_HIDDEN_ROUTES`). With the plain
  // system inset the last proposed payment sat behind the bar — on a screen
  // whose rows have just become tappable, an unreachable row is a row that does
  // not work.
  const clearance = useTabBarClearance();
  const pull = usePullRefresh();
  const { t, locale } = useStrings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const [collapseRef, collapse] = useCollapsingTitle();

  // Identity for "which member am I", from the session rather than the profile:
  // the session is on the device at launch, the profile is a fetch that lands
  // later, and in the gap `profile?.id` is undefined — which `isViewer` refuses
  // to match, but only if it is given the right thing to compare. See
  // `lib/auth.useViewerId`.
  const viewerId = useViewerId();

  const { group, members, everyone, expenses } = useGroup(groupId);
  const ledger = useGroupLedger(groupId, viewerId);
  const { blockedIds } = useBlockedUsers();
  const mergePersonIds = useGhostMergePersonIds();
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);

  // Never "You": the three sentences below already have their own you-forms,
  // and "You pays Ravi" is not a sentence in any of the four languages. A
  // blocked person keeps the ghost name they wear everywhere else (A62), and it
  // travels into the destination so that screen never flashes the real one.
  const nameOf = useCallback(
    (memberId: string): string => {
      return memberNameById(lookup, memberId, {
        viewerId: null,
        blocked: blockedIds,
        someone: t.misc.someone,
        leftLabel: t.misc.memberLeft,
      });
    },
    [blockedIds, lookup, t.misc.someone, t.misc.memberLeft],
  );

  // Where a row goes when it is tapped: the person on it who is not you, one
  // screen up from this group — every group you share with them.
  //
  // The key has to be spelled the way the database spells it (`personKeyOf` is
  // the same COALESCE the `waves_person_group_balances` view keys on), or the
  // tap points at a stranger's ledger. Null means the row leads nowhere and
  // must not look as though it does: yourself, and a member who exists only in
  // the local queue and whose id the server has never seen.
  const personKeyFor = useCallback(
    (member: MemberRow | undefined): string | null => {
      if (!member) return null;
      if (member.id === ledger.myMemberId) return null;
      if (isViewer(member, viewerId)) return null;
      if (member.pending) return null;
      return personKeyOf({
        profileId: member.profile_id,
        mergePersonId: mergePersonIds.get(member.id) ?? null,
        memberId: member.id,
      });
    },
    [ledger.myMemberId, mergePersonIds, viewerId],
  );

  // In a group with families the plan runs over the families, named by their
  // heads — the same lens and labels the Balances tab settles with.
  const units = group.data?.units ?? null;
  const familiesOn = useFlagEnabled('group_units') && hasFamilies(units);
  const transfers = useMemo(
    () => (familiesOn ? familyTransfers(ledger.net, units) : ledger.transfers),
    [familiesOn, ledger.net, ledger.transfers, units],
  );
  const items = useMemo(
    () => simplifyItems(transfers, ledger.myMemberId),
    [ledger.myMemberId, transfers],
  );

  const labelOf = useCallback(
    (memberId: string): string =>
      familiesOn ? familyLabel(units, memberId, nameOf(memberId)) : nameOf(memberId),
    [familiesOn, nameOf, units],
  );

  // Share the plan as a picture plus text, both carrying the group's join link: the people who
  // have to pay are usually in a chat, not in the app, and each share is also an invite.
  const planCardRef = useRef<View | null>(null);
  const [ensuredToken, setEnsuredToken] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const joinToken = group.data?.join_token ?? ensuredToken;
  const link = joinToken ? groupJoinLink(joinToken) : null;
  const groupName = groupLabel(group.data, members.data ?? [], viewerId);
  const planRows = useMemo(
    () =>
      transfers.map((transfer, index) => ({
        key: `${index}-${transfer.from}-${transfer.to}-${transfer.currency}`,
        // Names, never "You": this goes to other people.
        sentence: fill(t.simplifyPaysWhom, {
          from: labelOf(transfer.from),
          to: labelOf(transfer.to),
        }),
        amount: formatParts(
          { minor: transfer.amount, currency: transfer.currency as CurrencyCode },
          { locale, trimZeros: true },
        ).text,
      })),
    [labelOf, locale, t.simplifyPaysWhom, transfers],
  );
  // A trip's recap rides along on the card and in the text: its total and the numbers people repeat.
  const planRecap = useMemo(() => {
    if (group.data?.type !== 'trip') return null;
    const blocks = tripRecap(expenses.rows, group.data).byCurrency;
    const block = blocks.find((b) => b.currency === group.data?.default_currency) ?? blocks[0];
    if (!block) return null;
    const fmt = (minor: bigint): string =>
      formatParts({ minor, currency: block.currency as CurrencyCode }, { locale, trimZeros: true })
        .text;
    const rows = [
      block.biggestExpense && {
        key: 'biggest',
        label: `${t.tripInsights.biggestBill}: ${block.biggestExpense.description}`,
        amount: fmt(block.biggestExpense.amountMinor),
      },
      block.topCategory && {
        key: 'category',
        label: `${t.tripInsights.mostSpentOn}: ${recapCategoryLabel(t, expenses.rows, block.topCategory.category)}`,
        amount: fmt(block.topCategory.totalMinor),
      },
      block.topPayer && {
        key: 'payer',
        label: `${t.tripInsights.paidMost}: ${nameOf(block.topPayer.member)}`,
        amount: fmt(block.topPayer.paidMinor),
      },
    ].filter((row): row is { key: string; label: string; amount: string } => Boolean(row));
    return {
      title: t.tripInsights.recap,
      // Every currency's subtotal and count: the picture never drops a currency the trip was billed in.
      total: blocks
        .map(
          (b) =>
            `${formatParts({ minor: b.totalMinor, currency: b.currency as CurrencyCode }, { locale, trimZeros: true }).text} · ${fill(t.tripInsights.expenseCount, { n: String(b.expenseCount) })}`,
        )
        .join(' + '),
      rows,
    };
  }, [expenses.rows, group.data, locale, nameOf, t]);
  const sharePlan = async (): Promise<void> => {
    if (sharing || (planRows.length === 0 && !planRecap)) return;
    setSharing(true);
    try {
      let token = joinToken;
      if (!token && !isDemoGroupId(groupId)) {
        try {
          token = await ensureGroupJoinToken(groupId);
          setEnsuredToken(token);
          // Let the card repaint with the QR before it is captured.
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        } catch {
          token = null;
        }
      }
      const url = token ? groupJoinLink(token) : null;
      const text = [
        `${groupName} · ${t.whoPaysWhom}`,
        ...planRows.map((row) => `${row.sentence} ${row.amount}`),
        ...(planRecap
          ? [
              '',
              `${planRecap.title}: ${planRecap.total}`,
              ...planRecap.rows.map((row) => `${row.label} ${row.amount}`),
            ]
          : []),
        ...(url
          ? ['', t.people.shareMessage.replace('{group}', groupName).replace('{link}', url)]
          : []),
      ].join('\n');
      const textOnly = async (): Promise<void> => {
        await Share.share({ message: text });
      };
      if (!url) await textOnly();
      else
        await shareInviteCard({
          cardRef: planCardRef,
          width: PLAN_CARD_WIDTH * 3,
          filename: 'waves-plan-card.png',
          dialogTitle: text,
          text,
          subject: groupName,
          target: 'any',
          fallback: textOnly,
        });
    } finally {
      setSharing(false);
    }
  };

  const renderItem = useCallback(
    ({ item, index }: { item: SimplifyItem; index: number }) => {
      if (item.kind === 'heading') {
        return (
          <View style={{ paddingTop: theme.spacing.sm }}>
            <SectionHeader
              title={item.section === 'yours' ? t.simplifyYourPayments : t.simplifyOtherPayments}
            />
          </View>
        );
      }

      const { transfer, side, personId, isLast } = item;
      const isFirst = items[index - 1]?.kind !== 'transfer';
      const person = lookup.get(personId);
      const label = labelOf;
      const personName = label(personId);
      // Three sentences for three positions, rather than one sentence with the
      // reader's name dropped into it. `youPayName` and `namePaysYou` are the
      // settle screen's own words, so the screen that proposes a payment and
      // the screen that records it say the same thing.
      const sentence =
        side === SimplifySide.YouPay
          ? fill(t.youPayName, { name: personName })
          : side === SimplifySide.YouReceive
            ? fill(t.namePaysYou, { name: personName })
            : fill(t.simplifyPaysWhom, {
                from: label(transfer.from),
                to: label(transfer.to),
              });
      const personKey = personKeyFor(person);

      return (
        <TransferRow
          sentence={sentence}
          avatarName={personName}
          member={person}
          ghost={Boolean(person && (isGhost(person) || isBlockedMember(person, blockedIds)))}
          amount={transfer.amount}
          currency={transfer.currency as CurrencyCode}
          locale={locale}
          direction={
            side === SimplifySide.YouPay
              ? BalanceDirection.YouOwe
              : side === SimplifySide.YouReceive
                ? BalanceDirection.OwedToYou
                : null
          }
          position={rowPosition(isFirst, isLast)}
          openHint={t.people.seeSharedGroups}
          onPress={
            personKey
              ? () =>
                  router.push(
                    `/friends/person/${encodeURIComponent(personKey)}?name=${encodeURIComponent(
                      personName,
                    )}` as never,
                  )
              : undefined
          }
        />
      );
    },
    [blockedIds, items, labelOf, locale, lookup, personKeyFor, t, theme.spacing.sm],
  );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={t.whoPaysWhom}
        subtitle={groupName}
        collapse={collapse}
        trailing={
          planRows.length > 0 || planRecap ? (
            <IconButton label={t.common.share} onPress={() => void sharePlan()}>
              <Ionicons name="share-outline" size={iconSize.lg} color={theme.color.brand} />
            </IconButton>
          ) : undefined
        }
      />

      {/* The same recycled list the group ledger uses. A pairwise group of
          thirty people proposes a few hundred payments, and mounting all of them
          at once was the other half of why this screen felt heavy. */}
      <FlashList
        ref={collapseRef}
        scrollEventThrottle={16}
        data={items}
        // A row's destination is not in its own data — it comes from who you are
        // in this group, from the ghost merges on this phone, and from who you
        // have blocked — so those go here, or a recycled row keeps whatever
        // tappability and whatever name it was first drawn with.
        extraData={`${locale}|${ledger.myMemberId ?? ''}|${mergePersonIds.size}|${blockedIds.size}|${theme.scheme}`}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        renderItem={renderItem}
        // Render well beyond the viewport so a fast fling never outruns
        // recycling into blank rows (the default 250px is cleared in a frame).
        drawDistance={1500}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={theme.color.brand}
          />
        }
        ListHeaderComponent={
          <>
            <LargeTitle collapse={collapse} title={t.whoPaysWhom} subtitle={groupName} />
            <View style={{ paddingTop: theme.spacing.lg, paddingBottom: theme.spacing.md }}>
              <Pressable
                accessibilityRole="link"
                accessibilityHint={t.group.settings}
                onPress={() => router.push(`/group/${groupId}/settings`)}
              >
                <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                    {group.data?.simplify_debts ? t.simplifyOn : t.simplifyOff}
                  </Text>
                  <Badge
                    label={plural(locale, transfers.length, t.simplifyPaymentsCount)}
                    tone="brand"
                  />
                </Row>
              </Pressable>
            </View>
          </>
        }
        ListEmptyComponent={
          group.isLoading ? null : <EmptyState title={t.allSettled} body={t.group.nobodyOwes} />
        }
      />
      {/* The picture "Share" sends, laid out far off to the side so it is never seen. Not
          opacity 0 or hidden: a view that is not painted captures blank. */}
      {planRows.length > 0 || planRecap ? (
        <View
          ref={planCardRef}
          collapsable={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: -10000, top: 0 }}
        >
          <SharedPlanCard
            groupName={groupName}
            title={t.whoPaysWhom}
            countLabel={plural(locale, planRows.length, t.simplifyPaymentsCount)}
            rows={planRows}
            recap={planRecap}
            link={link}
            scanTitle={t.people.cardScanTitle}
            joinLink={t.people.cardJoinLink}
          />
        </View>
      ) : null}
    </Screen>
  );
}

export default withScenicGroup(SimplifyScreen);
