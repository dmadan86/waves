import { withScenicGroup } from '@/components/ScenicScope';
import { AdSlot } from '@/components/AdSlot';
import { placeSlots } from '@/lib/adPlanPure';
import { useAdPlan } from '@/lib/useAdPlan';
import {
  memo,
  type ComponentProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, View } from 'react-native';

import { InteractionManager } from '@/lib/afterInteractions';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import Animated from 'react-native-reanimated';

import {
  Badge,
  Button,
  Card,
  directionalIcon,
  hapticLight,
  iconSize,
  MoneyText,
  Row,
  Screen,
  Text,
  useTheme,
  useTabBarClearance,
} from '@waves/ui';

import {
  memberLookup,
  useGhostMergePersonIds,
  useGroup,
  useGroupBudget,
  useGroupLedger,
  useGroupRealtime,
  useOpenReceipts,
  useCaptures,
  useDeleteExpense,
  useRestoreExpense,
} from '@/data/hooks';
import { myStake } from '@/data/activity';
import { expenseCaption } from '@/lib/expenseCaption';
import { StakePill, stakeColorFor } from '@/components/standard/StakePill';
import {
  LIST_TILE,
  ListCard,
  ListItem,
  PillButton,
  RowTile,
  SectionHeader,
  SegmentedPills,
} from '@/components/standard';
import { CompanyHome } from '@/components/company/CompanyHome';
import { useDialog } from '@/lib/dialog';
import {
  awaitingMyConfirm,
  balanceVerdict,
  familyBalanceItems,
  familyEmoji,
  familyLabel,
  familyTransfers,
  hasFamilies,
} from '@/lib/families';
import { useFlagEnabled } from '@/lib/flags';
import { CalmLabel, CalmScreen } from '@/components/calmScreens/CalmKit';
import { useCalmScreens } from '@/lib/calmScreens';
import {
  GroupCalmBalance,
  GroupCalmHeader,
  GroupCalmPlan,
} from '@/components/calmScreens/GroupCalm';
import { useRemoveDemo } from '@/demo/useRemoveDemo';
import { useRemind } from '@/lib/useRemind';
import { expenseTitle } from '@/data/expenseTitle';
import { useExpenseForNames } from '@/data/familyDependents';
import { FilterChip } from '@/components/personal/FilterChip';
import { ledgerDrillKey, ledgerDrillMatches, parseLedgerDrill } from '@/lib/ledgerDrill';
import { FooterWaves, WAVES_TUCK } from '@/components/FooterWaves';
import { MissingRatesCard } from '@/components/MissingRates';
import { personKeyOf } from '@/data/peopleBalances';
import { GroupNotFound } from '@/components/GroupNotFound';
import { GroupSkeleton } from '@/components/Skeletons';
import {
  byCodeUnit,
  balanceDirection,
  BalanceDirection,
  copyFor,
  deadLettered,
  format,
  formatParts,
  money,
  type CurrencyCode,
  moneyAccessibilityLabel,
  paidBy,
  type MemberId,
  unitOf,
  hasHouseholdHome,
  isPoolGroup,
  deviceTimeZone,
  fallbackCurrency,
} from '@waves/core';
import { useBlockedUsers } from '@/data/blocked';
import { useGroupRecurring } from '@/data/groupRecurring';
import { GROUP_REPEAT_HIDDEN } from '@/lib/groupRepeat';
import {
  displayName,
  groupLabel,
  GroupType,
  isBlockedMember,
  isGhost,
  isViewer,
  payableAt,
  type ExpenseRow,
  type ExpenseVersionRow,
  type MemberRow,
} from '@/data/types';
import { deviceSupportsUpi, fill, plural, useStrings } from '@/i18n';
import { convertedTotal } from '@/lib/expenseConversion';
import { groupExpensesByPayer, openPayerRows, payerKey } from '@/lib/expensesByPayer';
import { showsVendorTools } from '@/lib/eventOrganizer';
import { useViewerId } from '@/lib/auth';
import { COMPANIES_ENABLED } from '@/lib/companiesEnabled';
import { useGroupBaseline, useMarkGroupSeen } from '@/lib/useGroupUnread';
import { newMarksSince, type NewKind } from '@/lib/groupNew';
import { NewDot, NewPill } from '@/components/NewMark';
import { UNREAD_GREEN } from '@/components/UnreadDot';
import { canRemindFromBalanceRow } from '@/lib/balanceRowActions';
import { leftWithBalance } from '@/lib/settleRow';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';

import { CategoryBadge } from '@/components/Category';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { withinRestoreWindow } from '@/data/recentActivity';
import { type MenuAnchor } from '@/components/SortMenu';
import { VoiceAddedStrip } from '@/components/VoiceAddedStrip';
import { useVoiceDefaultSpace, useVoiceAdded } from '@/lib/voiceSpaceStore';
import { ExpenseFilterBar, type ExpenseScope } from '@/components/ExpenseFilterBar';
import { ExpenseFilterSheet } from '@/components/ExpenseFilterSheet';
import { filterPillText } from '@/lib/expenseFilterSummary';
import { GroupDrafts } from '@/components/GroupDrafts';
import { GroupHero } from '@/components/GroupHero';
import { GroupSlimBar } from '@/components/GroupSlimBar';
import { CollapsingHeader, useCollapsingScroll } from '@/components/standard/CollapsingHero';
import { HouseholdTabScreen } from '@/components/household/HouseholdTabScreen';
import { StatusBar } from 'expo-status-bar';
import { AnimatedFlashList } from '@/components/hero/ScenicScreen';
import { HouseholdHome } from '@/components/HouseholdHome';
import { HouseholdScreen } from '@/components/household/HouseholdScreen';
import { monthSpend } from '@/lib/householdHome';
import { todayIso, useGroupRecords } from '@/data/personal';
import { groupRentalsSummary, hasGroupRentals } from '@/lib/rentalScope';
import { PendingMark } from '@/components/PendingMark';
import { PendingPaymentCard } from '@/components/PendingPaymentCard';
import { SyncBanner } from '@/components/SyncBanner';
import { useSync } from '@/sync';
import { usePullRefresh } from '@/lib/pullRefresh';
import {
  SettleConfirm,
  isSettleItem,
  SettleHistory,
  SettleItemRow,
  useSettleFlow,
  useSettleItems,
  type SettleItem,
} from '@/components/settle/SettleBody';
import { groupTabFromParam } from '@/lib/groupTab';
import { showEmptyAddCta } from '@/lib/emptyAddCta';
import { EmptyStateCta } from '@/components/EmptyStateCta';
import { DepartedExpensesBanner } from '@/components/DepartedExpensesBanner';
import { KeyChangedBanner } from '@/components/KeyChangedBanner';
import { ImportProgressBanner } from '@/components/ImportProgressBanner';
import { useImportProgress } from '@/lib/importProgress';
import { useGuestGuard } from '@/lib/guestGuard';
import { VendorsBody } from '@/components/VendorsBody';
import { todayInZone } from '@/lib/eventDetailFacts';
import { TimelineBody } from '@/components/timeline/TimelineBody';
import { draftsForGroup } from '@/lib/groupDrafts';
import { amountMatches } from '@/lib/expenseSearch';
import { memberNameById, memberNameFor } from '@/lib/memberName';
import { directionForViewer, memberBalanceStatus, spokenRowBalance } from '@/lib/groupBalanceList';
import { PersonAvatar } from '@/components/PersonAvatar';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

enum Tab {
  Expenses = 'expenses',
  Balances = 'balances',
  Timeline = 'timeline',
  Map = 'map',
  /** Event groups only: vendor advances and balances (docs/event-organizer.md). */
  Vendors = 'vendors',
}

/** The tab a `?tab=` link opens; `settle` is the Balances tab's payments. */
function tabFromParam(param: string | undefined): Tab {
  const wanted = groupTabFromParam(param);
  return wanted === 'vendors' ? Tab.Vendors : wanted === 'balances' ? Tab.Balances : Tab.Expenses;
}

/**
 * How many rows a freshly-chosen tab paints before it grows to its real length.
 *
 * Comfortably more than a screenful on the tallest phone, so the window is never
 * something anybody can scroll to the end of in the frame it exists for.
 */
// The list that folds the hero: its scroll offset is read on the UI thread.
const ReanimatedFlashList = Animated.createAnimatedComponent(FlashList) as typeof FlashList;

const SWITCH_WINDOW = 24;

/**
 * Remind on a balances row, for somebody who owes this group money.
 *
 * Opens the same channel sheet as everywhere else (`useRemind`): Waves push for
 * a member on Waves, WhatsApp / SMS / Share for anybody. The Waves push keeps
 * the server's one-a-day rule and reads a rate limit as "already nudged today"
 * rather than an error. `requested` lets the row's screen-reader action open
 * the same sheet.
 */
function RemindChip({
  quiet,
  groupId,
  member,
  currency,
  amount,
  name,
  groupName,
  joinToken,
  requested,
  onRequestHandled,
}: {
  /** No visible chip (the payments card has the bell); the screen-reader action still opens the sheet. */
  quiet: boolean;
  groupId: string;
  member: MemberRow;
  currency: string;
  /** What they owe, positive. */
  amount: bigint;
  name: string;
  groupName: string;
  joinToken: string | null;
  requested: boolean;
  onRequestHandled: () => void;
}) {
  const { t, locale } = useStrings();
  const remind = useRemind({
    groupId,
    memberId: member.id,
    currency,
    joined: !isGhost(member),
    phone: member.invite_phone ?? null,
    joinToken,
    name,
    groupName,
    amountText: format(money(amount, currency as CurrencyCode), { locale, trimZeros: true }),
  });
  const { open } = remind;
  useEffect(() => {
    if (!requested) return;
    onRequestHandled();
    open();
  }, [requested, onRequestHandled, open]);
  const note = remind.outcome?.label ?? (remind.reminded ? t.people.reminded : null);

  if (quiet && !note) return remind.sheet;
  if (note) {
    return (
      <>
        <Text variant="micro" tone="muted">
          {note}
        </Text>
        {remind.sheet}
      </>
    );
  }

  return (
    <>
      <Pressable
        onPress={remind.open}
        disabled={remind.pending}
        accessibilityRole="button"
        accessibilityLabel={t.people.remind}
        hitSlop={10}
        style={({ pressed }) => ({ opacity: pressed || remind.pending ? 0.6 : 1 })}
      >
        <Badge label={t.people.remind} tone="brand" />
      </Pressable>
      {remind.sheet}
    </>
  );
}

/**
 * One section of the expense feed: the expenses that fall in a single calendar
 * month, kept in the order they already arrive in. `date` is a specimen date
 * from the section, `null` for the bucket of rows with no version yet (nothing
 * to date). A month heading is what turns a long ledger from a wall of rows into
 * something you can skim — the pattern every bill-splitting app in the category
 * (Splitwise, Settle Up, Tricount) leans on.
 */
interface ExpenseSection<T> {
  readonly key: string;
  readonly date: string | null;
  readonly rows: readonly T[];
}

/**
 * Cluster the feed into month sections, newest expense date first. The list
 * arrives newest-added first; a stable sort on the date puts a back-dated bill
 * in its place (an Oct 13 lunch added today sits under Oct 13, not on top) and
 * keeps newest-added first among same-day rows. Undated rows (no current
 * version) trail, in their own bucket.
 */
function groupExpensesByMonth<T extends { currentVersion: ExpenseVersionRow | null }>(
  items: readonly T[],
  /** 7 = "YYYY-MM" (a month section); 0 = one section for everything (the calm screens' "Latest"). */
  keyLength: 0 | 7 | 10 = 7,
): ExpenseSection<T>[] {
  const order: string[] = [];
  const buckets = new Map<string, T[]>();
  // ISO dates, so a string compare is a date compare; "" puts undated rows last,
  // as the web feed (lib/ledgerFeed.ts) does.
  const dateOf = (item: T) => item.currentVersion?.expense_date ?? '';
  const byDate = [...items].sort((a, b) =>
    dateOf(a) < dateOf(b) ? 1 : dateOf(a) > dateOf(b) ? -1 : 0,
  );
  for (const item of byDate) {
    const date = item.currentVersion?.expense_date ?? null;
    // "YYYY-MM" groups a calendar month; "~" is the bucket for the rare undated row.
    const key = date ? date.slice(0, keyLength) : '~';
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
      order.push(key);
    }
    bucket.push(item);
  }
  return order.map((key) => {
    const rows = buckets.get(key)!;
    return { key, date: rows[0]?.currentVersion?.expense_date ?? null, rows };
  });
}

/**
 * A month heading — "November", or "November 2024" once the year is not this
 * one. The date is a plain calendar date (no zone), so it is read in UTC to
 * match the day the rest of the feed prints beside each expense.
 *
 * The two `Intl.DateTimeFormat`s are built once per locale by the screen and
 * handed in — constructing a formatter is expensive, and doing it inside the
 * heading (which the virtualized feed re-runs as it recycles) was the same
 * per-render allocation the expense rows had.
 */
function monthLabel(
  fmtSameYear: Intl.DateTimeFormat,
  fmtWithYear: Intl.DateTimeFormat,
  isoDate: string,
  now: number = Date.now(),
): string {
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return isoDate;
  const when = new Date(parsed);
  const sameYear = when.getUTCFullYear() === new Date(now).getUTCFullYear();
  return (sameYear ? fmtSameYear : fmtWithYear).format(when);
}

/** The first of a "YYYY-MM" month, as a Date the UTC-pinned month formatters read. */
function monthDate(key: string): Date {
  return new Date(`${key}-01T00:00:00Z`);
}

/**
 * One row of the virtualized expense feed. The feed used to render every expense
 * a group ever had at once inside a ScrollView; on a long-lived group that mounts
 * hundreds of rows on open. Flattening the month sections into a single typed list
 * lets FlashList recycle rows so only what is on screen is mounted — a `month`
 * item is the section heading, an `expense` item is one bill.
 */
type FeedItem =
  | SettleItem
  | { readonly kind: 'ad'; readonly key: string; readonly slot: number }
  | { readonly kind: 'month'; readonly key: string; readonly date: string }
  | {
      readonly kind: 'person';
      readonly key: string;
      readonly memberId: string | null;
      readonly total: bigint;
      readonly count: number;
      readonly expanded: boolean;
    }
  | {
      readonly kind: 'expense';
      readonly key: string;
      readonly expense: ExpenseRow;
      /** Added or edited by someone else since the reader last opened the group. */
      readonly mark: NewKind | null;
      readonly isFirst: boolean;
      readonly isLast: boolean;
    }
  | {
      readonly kind: 'balance';
      readonly key: string;
      readonly member: MemberRow;
      readonly balance: bigint;
      readonly isFirst: boolean;
      readonly isLast: boolean;
    }
  | {
      /** A family in the Families lens: its members' balances added up. */
      readonly kind: 'family';
      readonly key: string;
      readonly id: string;
      readonly name: string;
      readonly members: readonly MemberRow[];
      readonly balance: bigint;
      readonly expanded: boolean;
    };

/**
 * One expense row of the virtualized feed, memoized so a recycled row that lands
 * on the same expense does no work when the parent re-renders. Every prop is a
 * primitive or a reference the screen keeps stable across renders — `theme` and
 * `t` are memoized/static, `nameOf` is a `useCallback`, and `dateFmt` is built
 * once per locale — so the shallow `memo` compare holds and the fast fling never
 * has to re-run a row it already drew.
 *
 * `myMemberId` is lifted to a prop (not read from the ledger inside) precisely
 * so this stays a pure function of stable inputs.
 * The date is formatted with the hoisted `dateFmt`, not a fresh
 * `Intl.DateTimeFormat` per render, which was what made `renderItem` too slow to
 * keep up with recycling and left blank cells on a hard fling.
 */
const ExpenseFeedRow = memo(function ExpenseFeedRow({
  expense,
  mark,
  isFirst,
  isLast,
  myMemberId,
  groupId,
  groupCurrency,
  locale,
  dateFmt,
  dateFmtWithYear,
  t,
  theme,
  nameOf,
  forName,
  onRowMenu,
  calm = false,
}: {
  /** The calm screens: the right side says "you lent $715" in colour, with no pill under it. */
  calm?: boolean;
  expense: ExpenseRow;
  mark: NewKind | null;
  isFirst: boolean;
  isLast: boolean;
  myMemberId: MemberId | null;
  groupId: string;
  /** What this group counts in, so a foreign bill can say what it came to. */
  groupCurrency: string;
  locale: string;
  dateFmt: Intl.DateTimeFormat;
  dateFmtWithYear: Intl.DateTimeFormat;
  t: ReturnType<typeof useStrings>['t'];
  theme: ReturnType<typeof useTheme>;
  nameOf: (memberId: string | null) => string;
  /** Family groups (A87): the kid this was for, "for Aarav"; null when untagged. */
  forName: string | null;
  /** Press and hold opens the row's menu (duplicate, delete, or restore). */
  onRowMenu: (expense: ExpenseRow, anchor: MenuAnchor) => void;
}) {
  const version = expense.currentVersion;
  // An imported Splitwise expense can have several payers, so
  // "Asha paid ₹1,200" beside the expense total would put the
  // whole bill on whoever happens to sort first. One payer is
  // named and credited with what they actually put in; several
  // are counted, and the number beside them is the total they
  // put in between them. The rule is `paidBy`, shared with the
  // month drill-down so the two cannot disagree.
  const paid = paidBy(version?.payers ?? []);
  const paidLine =
    version === null
      ? fill(t.expense.paidByName, { name: nameOf(null) })
      : fill(t.expense.paidByNameAmount, {
          name:
            paid.kind === 'several'
              ? plural(locale, paid.count, t.misc.peopleCount)
              : nameOf(paid.memberId),
          amount: formatParts(
            // A payerless version still shows the bill's own total rather
            // than a zero nobody recorded.
            {
              minor: paid.amount > 0n ? paid.amount : BigInt(version.amount),
              currency: version.currency,
            },
            { locale, trimZeros: true },
          ).text,
        });
  // What a foreign bill came to in the group's own money, beside what was
  // actually handed over. Only ever from the rate stored on this expense, so
  // the row cannot show a figure the balance disagrees with — see
  // `convertedTotal`. Null for an expense already in the group's currency, and
  // for a foreign one nobody has given a rate yet.
  const converted = version ? convertedTotal(version, groupCurrency) : null;
  const paidLineWithRate = converted
    ? `${paidLine} (${formatParts(converted, { locale, trimZeros: true }).text})`
    : paidLine;
  // What this one expense did to *your* balance: what you put in
  // beyond your share (you lent), or your share of what somebody
  // else put in (you borrowed). The row used to end in the
  // expense total, which is the group's number and never the
  // answer to the question somebody opens a ledger with. The
  // total keeps its place in the subtitle.
  const stake = myStake(version, myMemberId);
  // A foreign bill reads in the group's money first: the stake converted at the
  // rate stored on this bill (the same number the balance uses), with what was
  // actually paid under it. No stored rate, no conversion — the bill stands in
  // its own currency and says so where the direction would go.
  const foreign = version !== null && version.currency !== groupCurrency;
  const stakeHere =
    foreign && stake !== null && stake !== 0n && converted
      ? convertedTotal({ ...version, amount: String(stake < 0n ? -stake : stake) }, groupCurrency)
      : null;
  // Flat row: the category is the badge on the left, not the row's
  // colour. A deleted row is dimmed rather than hidden, so the
  // ledger stays visibly append-only.
  const title = expenseTitle(version?.description, version?.category, t, version?.category_meta);
  // The direction of your stake, said in words. It rides under the amount on the
  // right and doubles as the label the muted date pairs with — "you lent · 19
  // Mar" — so the row's meaning is the sign on the amount, not the row's colour.
  const directionLabel =
    stake === null
      ? t.expense.notInvolved
      : stake > 0n
        ? t.expense.youLent
        : stake < 0n
          ? t.expense.youBorrowed
          : t.allSettled;
  // Keep the date with the payer details so the amount column stays compact.
  const expenseDate = version ? new Date(version.expense_date) : null;
  const dateStamp = expenseDate
    ? (expenseDate.getUTCFullYear() === new Date().getFullYear()
        ? dateFmt
        : dateFmtWithYear
      ).format(expenseDate)
    : null;
  // The right column's date-line: the direction and the date, joined the way the
  // subtitle joins its parts. Undated rows (no version) show the label alone.
  const foreignStake = foreign && stake !== null && stake !== 0n;
  const caption = expenseCaption(stake, t.expense);
  // A foreign bill says its stake (or "no rate yet") in the same neutral pill.
  const pillLabel = foreignStake
    ? stakeHere
      ? formatParts(
          { minor: stake < 0n ? -stake : stake, currency: version.currency },
          { locale, trimZeros: true },
        ).text
      : t.expense.noRateShort
    : caption.label;
  const pillKind = foreignStake ? 'neutral' : caption.kind;
  // The whole row is one button to a screen reader, so the money a sighted user
  // reads on the right has to ride the row's label — otherwise it announces the
  // title alone and never the amount. The magnitude (the direction is already in
  // words), the direction and the date, comma-joined so it reads as a list, not
  // "dot". Everything from the right column is gated on `version`, so a row with
  // nothing priced on the right announces nothing extra either.
  const amountA11y =
    version && stake !== null && stake !== 0n
      ? formatParts(
          { minor: stake < 0n ? -stake : stake, currency: version.currency },
          { locale, trimZeros: true },
        ).text
      : null;
  const rowLabel = [
    title,
    mark === 'new'
      ? t.expense.fresh.newA11y
      : mark === 'edited'
        ? t.expense.fresh.editedA11y
        : null,
    version ? directionLabel : null,
    stakeHere ? formatParts(stakeHere, { locale, trimZeros: true }).text : null,
    amountA11y,
    dateStamp,
  ]
    .filter(Boolean)
    .join(', ');
  // The amount's colour: blue when you lent, the negative red when you borrowed
  // (the sign is also said in words under it, so colour is never the only cue).
  const stakeColor = stakeColorFor(stake, theme);
  return (
    <View style={expense.deleted_at ? { opacity: 0.55 } : undefined}>
      <ListItem
        position={isFirst && isLast ? 'only' : isFirst ? 'first' : isLast ? 'last' : 'middle'}
        onPress={() =>
          router.push(
            `/group/${groupId}/expense/${expense.id}${mark ? `?${mark === 'new' ? 'new' : 'edited'}=1` : ''}`,
          )
        }
        accessibilityLabel={rowLabel}
        onLongPress={(event) => {
          hapticLight();
          const { pageX, pageY } = event.nativeEvent;
          onRowMenu(expense, { x: pageX, y: pageY, width: 0, height: 0 });
        }}
        leading={
          calm ? undefined : (
            <CategoryBadge
              category={version?.category}
              meta={version?.category_meta}
              description={version?.description}
              size={LIST_TILE}
            />
          )
        }
        title={title}
        titleAccessory={
          mark ? (
            <>
              <NewDot />
              <NewPill label={mark === 'new' ? t.expense.fresh.new : t.expense.fresh.edited} />
            </>
          ) : undefined
        }
        subtitle={
          calm && version
            ? [
                fill(t.expense.paidByName, {
                  name:
                    paid.kind === 'several'
                      ? plural(locale, paid.count, t.misc.peopleCount)
                      : nameOf(paid.memberId),
                }),
                plural(locale, version.shares.length, t.calmScreens.groupSplitWays),
              ].join(' · ')
            : [
                paidLineWithRate,
                // "Paid to", only when set: "You paid ₹1,000 · to Car rental".
                version?.payee ? fill(t.expense.payee.to, { payee: version.payee }) : null,
                // The work tag, only when set: "You paid ₹500 · Work".
                version?.reimbursable ? t.expense.reimbursable.chip : null,
                // Family: "School fees · for Aarav". A label; the split is unchanged.
                forName ? fill(t.familyPeople.forTag, { name: forName }) : null,
                expense.deleted_at ? t.expense.deleted : null,
                dateStamp,
                (version?.version_no ?? 1) > 1
                  ? plural(locale, version!.version_no - 1, t.expense.editedTimes)
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
        }
        amount={
          calm && version ? (
            <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
              <Text
                numberOfLines={1}
                style={{ fontSize: 15, fontWeight: '700', textAlign: 'right' }}
              >
                {
                  formatParts(
                    { minor: BigInt(version.amount), currency: version.currency },
                    { locale, trimZeros: true },
                  ).text
                }
              </Text>
              {expense.pending ? <PendingMark /> : null}
            </Row>
          ) : version ? (
            <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
              {stake !== null && stake !== 0n ? (
                <MoneyText
                  amount={stakeHere ? (stake < 0n ? -stakeHere.minor : stakeHere.minor) : stake}
                  currency={stakeHere ? stakeHere.currency : version.currency}
                  locale={locale}
                  mode="balance"
                  fadeFraction={false}
                  numberOfLines={1}
                  variant="subheading"
                  style={{ fontSize: 15, lineHeight: 20, fontWeight: '700', color: stakeColor }}
                />
              ) : null}
              {expense.pending ? <PendingMark /> : null}
            </Row>
          ) : undefined
        }
        caption={
          version && !calm ? (
            <StakePill label={pillLabel} kind={pillKind} color={stakeColor} />
          ) : undefined
        }
      />
    </View>
  );
});

/** Joined card edges keep member rows virtualized within one balance section. */
function BalanceCard({
  theme,
  isFirst = true,
  isLast = true,
  children,
}: {
  theme: ReturnType<typeof useTheme>;
  isFirst?: boolean;
  isLast?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: theme.color.surface,
        borderTopLeftRadius: isFirst ? theme.radius.lg : 0,
        borderTopRightRadius: isFirst ? theme.radius.lg : 0,
        borderBottomLeftRadius: isLast ? theme.radius.lg : 0,
        borderBottomRightRadius: isLast ? theme.radius.lg : 0,
        borderWidth: 1,
        borderColor: theme.color.border,
        borderTopWidth: isFirst ? 1 : 0,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** The month menu's key for "every month". */

function LedgerGroupScreen() {
  const theme = useTheme();
  // The root bar is over this screen, so the room starts from the bar's own
  // clearance rather than the bare system inset. The extra 36 has no cause
  // anywhere in this file — there is no floating action and no pinned footer
  // asking for it — it is simply what the hardcoded 112 this replaces comes to
  // once the bar (60) and its breath (16) are taken out, kept so the ledger
  // renders exactly as it did. Derived rather than hardcoded so it follows
  // `BAR_HEIGHT` instead of quietly sliding under a taller bar one day.
  const tabBarClearance = useTabBarClearance();
  const clearance = tabBarClearance + 36;
  const pull = usePullRefresh();
  // The calm Expenses screen for assigned testers who have it on (Settings → Try the new screens).
  const calm = useCalmScreens();
  const { t, locale } = useStrings();
  // `?welcome=trip` is set once, by the create screen, when a trip is made
  // without dates — it opens this group with a one-time plan-your-trip nudge.
  // The param is gone on any later visit, so the nudge is a moment, not a nag.
  const {
    id,
    welcome,
    tab: tabParam,
    vendorFilter,
    category: drillCategory,
    uncategorized: drillUncategorized,
    from: drillFrom,
    to: drillTo,
    currency: drillCurrency,
  } = useLocalSearchParams<{
    id: string;
    welcome?: string;
    /** 'vendors' opens the Vendors tab (Plan's "View all"). */
    tab?: string;
    vendorFilter?: string;
    /** Home's category rows: narrow the household ledger to one category and date range. */
    category?: string;
    uncategorized?: string;
    from?: string;
    to?: string;
    currency?: string;
  }>();
  const groupId = id ?? '';
  // Identity for "which member am I", from the session rather than the profile:
  // the session is on the device at launch, the profile is a fetch that lands
  // later, and in the gap `profile?.id` is undefined — which `isViewer` refuses
  // to match, but only if it is given the right thing to compare. See
  // `lib/auth.useViewerId`.
  const viewerId = useViewerId();
  // Opening the group reads its news: the unread dot on its Home and Groups
  // rows goes out (and stays out for what lands while it is open).
  useMarkGroupSeen(groupId || null);
  // When the reader last opened this group, as it stood before this visit marked
  // it seen: what "new" is measured from, held for the whole visit.
  const lastSeenAt = useGroupBaseline(groupId || null);
  const [tab, setTab] = useState<Tab>(tabFromParam(tabParam));
  // A link to a group already open (Settle up from its own settings) changes the tab.
  const [seenTabParam, setSeenTabParam] = useState(tabParam);
  if (tabParam !== seenTabParam) {
    setSeenTabParam(tabParam);
    if (tabParam) setTab(tabFromParam(tabParam));
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const menuAnchor = useOverflowAnchor();
  // The Expenses tab's filters: who paid, which month, and a text search.
  const [scope, setScope] = useState<ExpenseScope>('all');
  const [monthKey, setMonthKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // The expense whose ⋮ menu is open, if any.
  const [filterOpen, setFilterOpen] = useState(false);
  // Session-only: group the Expenses tab by date (months) or by who paid.
  const [byPerson, setByPerson] = useState(false);
  // By person, each payer is a heading that opens to its bills; all start shut.
  const [openPayers, setOpenPayers] = useState<ReadonlySet<string>>(new Set());
  const [tripNudgeDismissed, setTripNudgeDismissed] = useState(false);

  // Live updates from the other devices in this group (TDR §1).
  useGroupRealtime(groupId);
  // The refused-change state still needs somewhere to act (retry / discard), so
  // the header glyph is paired with the one banner that carries buttons; the
  // ambient offline / syncing states are the header glyph's job now (below).
  const { queue, rejected, twoStepRequired } = useSync();
  const toast = useToast();

  const { group, members, everyone, expenses, settlements, activity } = useGroup(groupId);
  // Family groups (A87): expense id -> the kid it was for. Empty elsewhere.
  const forNames = useExpenseForNames(groupId);
  // Changes whenever a tag does, so the list redraws a retagged row.
  const forNamesKey = useMemo(
    () => [...forNames].map(([expenseId, name]) => `${expenseId}=${name}`).join(','),
    [forNames],
  );
  // Home's category drill-in; its chip dismisses this arrival only (a new one shows again).
  const arrivedDrill = parseLedgerDrill({
    category: drillCategory,
    uncategorized: drillUncategorized,
    from: drillFrom,
    to: drillTo,
    currency: drillCurrency,
  });
  const [dismissedDrill, setDismissedDrill] = useState('');
  // A fresh arrival from Home (or leaving the drill) re-arms the chip and shows the expenses.
  const [seenDrill, setSeenDrill] = useState(ledgerDrillKey(arrivedDrill));
  if (ledgerDrillKey(arrivedDrill) !== seenDrill) {
    setSeenDrill(ledgerDrillKey(arrivedDrill));
    setDismissedDrill('');
    if (arrivedDrill) setTab(Tab.Expenses);
  }
  const drill =
    hasHouseholdHome(group.data) && ledgerDrillKey(arrivedDrill) !== dismissedDrill
      ? arrivedDrill
      : null;
  const [a11yRemindId, setA11yRemindId] = useState<string | null>(null);
  const clearA11yRemind = useCallback(() => setA11yRemindId(null), []);
  const ledger = useGroupLedger(groupId, viewerId);
  // The family lens (behind `group_units`): balances and settle-up by family,
  // with People one tap away. A family settles as one — the plan runs over
  // the families' balances and is recorded between the two heads.
  const units = group.data?.units ?? null;
  const familiesOn = useFlagEnabled('group_units') && hasFamilies(units);
  const [lens, setLens] = useState<'families' | 'people'>('families');
  const familyLens = familiesOn && lens === 'families';
  // Stored families decide who pays (as on Home), whatever the flag or lens.
  const familyPlan = hasFamilies(units);
  const { choose } = useDialog();
  const pickLens = async (): Promise<void> => {
    const picked = await choose({
      title: t.group.everyonesBalance,
      options: [
        { id: 'families', label: t.families.byFamily },
        { id: 'people', label: t.families.byPerson },
      ],
    });
    if (picked === 'families' || picked === 'people') setLens(picked);
  };
  const [openFamilies, setOpenFamilies] = useState<ReadonlySet<string>>(new Set());
  // Payments follow the family plan in both lenses: the People lens only
  // changes how balances are listed, or a member could pay a share the
  // family's settler has already paid.
  const lensLedger = useMemo(
    () =>
      familyPlan
        ? // Settler to settler: only a family's settler pays or collects for it.
          { ...ledger, transfers: familyTransfers(ledger.net, units) }
        : ledger,
    [familyPlan, ledger, units],
  );
  // Settling up lives on the Balances tab: its payments, history and confirm sheet.
  // Once a payment is recorded the user stays here, on the balances that moved.
  const settleLabelOf = useMemo(
    () =>
      familyPlan
        ? (memberId: string, name: string) => familyLabel(units, memberId, name)
        : undefined,
    [familyPlan, units],
  );
  const settlePartyOf = useMemo(
    () => (familyPlan ? (memberId: string) => unitOf(units, memberId) ?? memberId : undefined),
    [familyPlan, units],
  );
  const settleFlow = useSettleFlow(
    groupId,
    lensLedger,
    () => {
      setTab(Tab.Balances);
    },
    settleLabelOf,
    settlePartyOf,
  );
  // The settle rows read the flow through a ref, so a row's props stay stable between renders.
  const settleFlowRef = useRef(settleFlow);
  useEffect(() => {
    settleFlowRef.current = settleFlow;
  });
  const settleItems = useSettleItems(settleFlow);
  const removeDemo = useRemoveDemo(() => router.dismissTo('/'));
  const openReceipts = useOpenReceipts(groupId);
  const importProgress = useImportProgress();
  const guestGuard = useGuestGuard();

  // Press and hold on an expense row: duplicate or delete it (restore, if it is already deleted).
  // The row stays set after the menu closes, so the card keeps its rows through its fade-out.
  const [rowMenu, setRowMenu] = useState<{ expense: ExpenseRow; anchor: MenuAnchor } | null>(null);
  const [rowMenuOpen, setRowMenuOpen] = useState(false);
  const openRowMenu = useCallback((expense: ExpenseRow, anchor: MenuAnchor) => {
    setRowMenu({ expense, anchor });
    setRowMenuOpen(true);
  }, []);
  const deleteExpense = useDeleteExpense(groupId);
  const restoreExpense = useRestoreExpense(groupId);
  const rowMenuItems: OverflowMenuItem[] = (() => {
    const expense = rowMenu?.expense;
    if (!expense) return [];
    if (expense.deleted_at)
      // Past the server's 30-day window a restore is refused, so it is not offered.
      return !withinRestoreWindow(expense.deleted_at)
        ? []
        : [
            {
              icon: 'refresh',
              label: t.expense.restore,
              onPress: () => {
                if (guestGuard.blockWrite()) return;
                restoreExpense.mutate(expense.id, {
                  onError: () => toast.show(t.expense.restoreFailed, 'negative'),
                  onSuccess: () => toast.show(t.expense.restoredToast),
                });
              },
            },
          ];
    return [
      {
        icon: 'copy-outline',
        label: t.expense.duplicateAction,
        onPress: () => {
          if (guestGuard.blockWrite()) return;
          router.push(`/group/${groupId}/add-expense?duplicateOf=${expense.id}`);
        },
      },
      {
        icon: 'trash-outline',
        label: t.expense.deleteAction,
        tone: 'danger',
        onPress: () => {
          if (guestGuard.blockWrite()) return;
          deleteExpense.mutate(expense.id, {
            onError: () => toast.show(t.expense.deleteFailed, 'negative'),
            onSuccess: () =>
              toast.show(t.expense.deletedToast, 'positive', {
                label: t.common.undo,
                onPress: () => restoreExpense.mutate(expense.id),
              }),
          });
        },
      },
    ];
  })();

  const { blockedIds } = useBlockedUsers();
  const { rules: repeatingRules } = useGroupRecurring(groupId);
  // Share it: this month's spend against the household's monthly budget.
  const isPool = isPoolGroup(group.data);
  const householdBudget = useGroupBudget(groupId);
  const rentalRecords = useGroupRecords(hasGroupRentals(group.data?.type) ? groupId : undefined);
  const rentalMonth = todayIso().slice(0, 7);
  const rentals = useMemo(
    () =>
      groupRentalsSummary(
        rentalRecords,
        rentalMonth,
        group.data?.default_currency ?? fallbackCurrency(),
      ),
    [rentalRecords, rentalMonth, group.data?.default_currency],
  );
  const householdSpent = useMemo(
    () =>
      isPool
        ? monthSpend(
            expenses.rows
              .filter((row) => row.currentVersion && !row.deleted_at)
              .map((row) => ({
                date: row.currentVersion!.expense_date,
                amount: BigInt(row.currentVersion!.amount),
                currency: row.currentVersion!.currency,
              })),
            todayIso().slice(0, 7),
            group.data?.default_currency ?? fallbackCurrency(),
          )
        : 0n,
    [isPool, expenses.rows, group.data?.default_currency],
  );
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const nameOf = useCallback(
    (memberId: string | null): string => {
      return memberNameById(lookup, memberId, {
        viewerId,
        blocked: blockedIds,
        someone: t.misc.someone,
        leftLabel: t.misc.memberLeft,
      });
    },
    [blockedIds, lookup, viewerId, t.misc.someone, t.misc.memberLeft],
  );

  // Where a Balances row goes when it is tapped: that person, un-collapsed
  // across every group you share with them.
  //
  // The key has to be spelled the way the database spells it — `personKeyOf` is
  // the same COALESCE(profile_id, merge person_id, member_id) the
  // `waves_person_group_balances` view keys on — because a second, client-side
  // guess at who somebody is would point the screen at a stranger's ledger. A
  // ghost the viewer has merged folds through their merge, exactly as the
  // Friends list folds them, so the same tap lands on the same person from
  // either screen.
  //
  // Null means the row is a dead end, and a dead end must not look tappable:
  //   * yourself — there is no such thing as the groups you share with yourself;
  //   * a member who exists only in the local queue, whose id the server has
  //     never seen, and for whom the view would honestly answer "nothing" —
  //     which reads as "you are square", the wrong thing to say about somebody
  //     who has not been saved yet.
  // A blocked person is *not* a dead end: Friends opens them too, with their
  // name masked all the way through, and this passes the masked name along.
  const mergePersonIds = useGhostMergePersonIds();
  const personKeyFor = useCallback(
    (member: MemberRow): string | null => {
      // Both readings of "me", because `myMemberId` is derived from the members
      // and is null for the frame before they land — long enough for your own
      // row to be drawn as a doorway into yourself.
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

  // Date formatters built once per locale, not per row. Constructing an
  // `Intl.DateTimeFormat` is expensive; doing it inside the row renderer meant a
  // fast fling re-allocated a formatter for every recycled cell, slowing
  // `renderItem` enough to outrun recycling and flash blanks. `dateFmt` is the
  // day-and-month stamp on each expense; the two month formatters feed the
  // section headings (same output as before — long month, year only off-year).
  const dateFmt = useMemo(
    () => dateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    [locale],
  );
  const dateFmtWithYear = useMemo(
    () =>
      dateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const monthFmtShort = useMemo(
    () => dateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    [locale],
  );
  const monthFmtWithYear = useMemo(
    () => dateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    [locale],
  );
  // The feed, memoized so a re-render that leaves the ledger untouched does not
  // re-filter and re-section every expense. Hoisted above the loading/error
  // guards below so these hooks run in the same order on every render.
  // A deleted expense leaves the feed. It is not gone — the ledger is
  // append-only and the Activity tab still says who removed what — but the
  // feed is what the group owes today, and a "Show deleted" switch above it
  // was one more control for a question almost nobody asks.
  const visibleExpenses = useMemo(
    () => expenses.rows.filter((expense) => !expense.deleted_at),
    [expenses.rows],
  );
  // Entries added by voice that the reader has not opened this list for yet. Leaving
  // the list (or tapping the strip) counts as seen, so the Home dot clears too.
  const liveIds = useMemo(() => new Set(visibleExpenses.map((e) => e.id)), [visibleExpenses]);
  const voiceNew = useVoiceAdded().newIds(groupId, liveIds).length;
  const { defaultId: voiceDefaultId, setDefault: setVoiceDefault } = useVoiceDefaultSpace();
  // The months the ledger spans, newest first — what the month pill offers.
  const monthKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const expense of visibleExpenses) {
      const date = expense.currentVersion?.expense_date;
      if (date) keys.add(date.slice(0, 7));
    }
    return [...keys].sort(byCodeUnit).reverse();
  }, [visibleExpenses]);
  // A month that no longer has any expense (deleted, or a different group) must
  // not leave the feed empty behind a pill that cannot be seen to clear.
  const activeMonth = monthKey && monthKeys.includes(monthKey) ? monthKey : null;
  const myId = ledger.myMemberId;
  const filteredExpenses = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // A drill-in from Home stands alone: its own range, not the month, payer or search left open.
    const own = !drill;
    if (scope === 'all' && !activeMonth && !needle && !drill) return visibleExpenses;
    return visibleExpenses.filter((expense) => {
      const version = expense.currentVersion;
      if (
        drill &&
        !(
          version &&
          ledgerDrillMatches(drill, {
            category: version.category,
            date: version.expense_date,
            currency: version.currency,
          })
        )
      )
        return false;
      if (own && activeMonth && version?.expense_date.slice(0, 7) !== activeMonth) return false;
      if (own && scope !== 'all') {
        // "Mine" is what you paid for; "Others" is what somebody else paid.
        const iPaid = myId !== null && (version?.payers ?? []).some((p) => p.member_id === myId);
        if ((scope === 'mine') !== iPaid) return false;
      }
      if (own && needle) {
        const title = expenseTitle(
          version?.description,
          version?.category,
          t,
          version?.category_meta,
        );
        // "Paid to" counts too: "landlord" finds every rent bill.
        const byText = `${title} ${version?.description ?? ''} ${version?.payee ?? ''}`
          .toLowerCase()
          .includes(needle);
        // A number searches amounts too: "500" finds the ₹500.00 bill.
        if (!byText && !(version && amountMatches(needle, version.amount))) return false;
      }
      return true;
    });
  }, [visibleExpenses, scope, activeMonth, query, myId, t, drill]);
  const expenseSections = useMemo(
    () => groupExpensesByMonth(filteredExpenses, calm ? 0 : 7),
    [filteredExpenses, calm],
  );
  const payerSections = useMemo(
    () =>
      byPerson ? groupExpensesByPayer(filteredExpenses, group.data?.default_currency ?? '') : [],
    [byPerson, filteredExpenses, group.data?.default_currency],
  );
  // The month sections flattened into one recyclable list: a heading item per
  // month, then its expense rows. FlashList mounts only what is on screen, so a
  // group with a thousand bills opens as fast as one with ten.
  // Expenses someone else added or edited since the last visit (never the
  // reader's own), by expense id.
  const newMarks = useMemo(() => {
    const mine = new Set(
      (everyone.data ?? []).filter((m) => isViewer(m, viewerId)).map((m) => String(m.id)),
    );
    return newMarksSince(activity.data ?? [], (id) => mine.has(id), lastSeenAt);
  }, [activity.data, everyone.data, viewerId, lastSeenAt]);
  const adHandle = useAdPlan('group_expenses', {
    rowCount: filteredExpenses.length,
    listKey: groupId,
    // No ads while a search is typed into the list.
    surfaceState: { selectMode: query.trim().length > 0 },
  });
  const adSlotsKey = adHandle.plan.slots.join(',');
  const feedItems: FeedItem[] = useMemo(() => {
    const items: FeedItem[] = [];
    const pushRow = (expense: ExpenseRow, key: string, index: number, count: number) =>
      items.push({
        kind: 'expense',
        key,
        expense,
        mark: newMarks.get(expense.id)?.kind ?? null,
        isFirst: index === 0,
        isLast: index === count - 1,
      });
    if (byPerson) {
      for (const { key: pk, section, rows } of openPayerRows(payerSections, openPayers)) {
        items.push({
          kind: 'person',
          key: `person-${pk}`,
          memberId: section.memberId,
          total: section.total,
          count: section.rows.length,
          expanded: rows.length > 0,
        });
        // A bill with several payers repeats, so its key carries the payer.
        rows.forEach((e, i) => pushRow(e, `${pk}-${e.id}`, i, rows.length));
      }
    } else {
      for (const section of expenseSections) {
        if (section.date) {
          items.push({ kind: 'month', key: `month-${section.key}`, date: section.date });
        }
        section.rows.forEach((e, i) => pushRow(e, e.id, i, section.rows.length));
      }
    }
    // A row with a "new/edited" mark is never the one an ad follows.
    const blocked = new Set<number>();
    let n = 0;
    for (const item of items)
      if (item.kind === 'expense' && ++n && item.mark !== null) blocked.add(n);
    return placeSlots(
      items,
      adHandle.plan.slots,
      blocked,
      { row: 'expense', header: byPerson ? 'person' : 'month' },
      adHandle.minGap,
    ) as FeedItem[];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adHandle.plan.slots is the only part of the plan used
  }, [expenseSections, payerSections, openPayers, byPerson, newMarks, groupId, adSlotsKey]);
  // The "N new" pill: how many marked rows the feed holds, where the first
  // one is, and which rows are on screen — so it shows only while that first
  // one is out of sight, and tapping it scrolls there.
  const firstNewIndex = useMemo(
    () => feedItems.findIndex((item) => item.kind === 'expense' && item.mark !== null),
    [feedItems],
  );
  const newCount = useMemo(
    () => feedItems.filter((item) => item.kind === 'expense' && item.mark !== null).length,
    [feedItems],
  );
  const [viewable, setViewable] = useState<{ first: number; last: number } | null>(null);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: readonly { index: number | null }[] }) => {
      const indexes = viewableItems.map((v) => v.index).filter((i): i is number => i !== null);
      setViewable(
        indexes.length ? { first: Math.min(...indexes), last: Math.max(...indexes) } : null,
      );
    },
    [],
  );
  const showNewPill =
    tab === Tab.Expenses &&
    firstNewIndex >= 0 &&
    viewable !== null &&
    (firstNewIndex < viewable.first || firstNewIndex > viewable.last);
  // The Balances and Activity tabs ride the same virtualized list as Expenses,
  // one FeedItem per row, so switching to them renders only the handful of rows
  // on screen — not every member and every activity entry at once, which is what
  // made the tab switch stall (they were mapped in full inside the list footer).
  const balanceItems: FeedItem[] = useMemo(() => {
    // Anyone still in the group, plus anyone who left but is still owed or owes:
    // a departed member's open balance must not vanish from the list.
    const shown = (everyone.data ?? []).filter(
      (member) => !member.left_at || (ledger.balances.get(member.id) ?? 0n) !== 0n,
    );
    shown.sort((a, b) => Number(b.id === ledger.myMemberId) - Number(a.id === ledger.myMemberId));
    const row = (member: MemberRow, index: number, count: number): FeedItem => ({
      kind: 'balance',
      key: `balance-${member.id}`,
      member,
      balance: ledger.balances.get(member.id) ?? 0n,
      isFirst: index === 0,
      isLast: index === count - 1,
    });
    if (!familyLens)
      return [...settleItems, ...shown.map((member, index) => row(member, index, shown.length))];
    // One row per family, its people unfolding under it on a tap.
    const items: FeedItem[] = [...settleItems];
    for (const item of familyBalanceItems(units, shown, ledger.balances)) {
      if (item.kind === 'person') {
        items.push(row(item.member, items.length, 0));
        continue;
      }
      const expanded = openFamilies.has(item.id);
      items.push({
        kind: 'family',
        key: `family-${item.id}`,
        id: item.id,
        name: item.name,
        members: item.members,
        balance: item.balance,
        expanded,
      });
    }
    return items;
  }, [
    everyone.data,
    ledger.balances,
    ledger.myMemberId,
    familyLens,
    units,
    openFamilies,
    settleItems,
  ]);
  // The first row after the settle cards carries the "Everyone's balance" heading.
  const firstBalanceKey = balanceItems.find((item) => !isSettleItem(item))?.key;
  // The rows the list shows for the current tab. One source for `data`, so the
  // three tabs are the same list with different contents rather than a list plus
  // two hand-rolled footers.
  const tabData: FeedItem[] = tab === Tab.Balances ? balanceItems : feedItems;

  // The tab switch must not cost what the whole tab costs.
  //
  // Each tab's rows are memoised, so switching does not rebuild them — but
  // handing FlashList a different `data` makes it lay the new set out, and that
  // walk is per item. On a group with a thousand bills or a long activity trail
  // the whole walk landed between the tap and the first frame, which is the
  // pause somebody feels.
  //
  // So a freshly-chosen tab paints a screenful first and grows to its real
  // length on the next tick. `expandedTab` is the tab that has already grown:
  // choosing another one makes it stale, which is what re-arms the window with
  // no reset to write. `runAfterInteractions` is what makes the growth a *tick*
  // and not a stutter — it waits for the tap's own work to finish, so the first
  // frame never competes with it.
  const [expandedTab, setExpandedTab] = useState<Tab | null>(null);
  // The list is put back to the top on a tab change, before its data swaps. The
  // three tabs are wildly different lengths, and FlashList keeps its offset — so
  // switching from halfway down a long ledger landed on the end of a short
  // activity trail, or, now that a fresh tab paints a window first, on nothing
  // at all until the rest arrived.
  const listRef = useRef<FlashListRef<FeedItem>>(null);
  const {
    scrollY,
    range,
    onScroll: collapseScroll,
  } = useCollapsingScroll((offset, animated) =>
    listRef.current?.scrollToOffset({ offset, animated }),
  );
  const windowed = expandedTab !== tab;
  // The list mounts only once the push has finished sliding. Mounting it in the
  // first frame kept the JS thread busy for ~400 ms, so the row's press stayed
  // lit and the slide dropped to two frames.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => setSettled(true));
    const fallback = setTimeout(() => setSettled(true), 600);
    return () => {
      task.cancel();
      clearTimeout(fallback);
    };
  }, []);
  useEffect(() => {
    if (expandedTab === tab) return undefined;
    const task = InteractionManager.runAfterInteractions(() => setExpandedTab(tab));
    return () => task.cancel();
  }, [tab, expandedTab]);
  // Drafts (A34) are owned by the person, not the group, so they come from the
  // captures read rather than the ledger — filtered here to the ones addressed
  // to this group.
  const captures = useCaptures();
  const groupDrafts = useMemo(
    () => draftsForGroup(captures.data, groupId),
    [captures.data, groupId],
  );

  const listData: FeedItem[] = useMemo(
    () => (windowed && tabData.length > SWITCH_WINDOW ? tabData.slice(0, SWITCH_WINDOW) : tabData),
    [windowed, tabData],
  );
  // The Expenses tab with nothing on it: the empty state fits the screen, so
  // Android draws no overscroll glow over it. It still scrolls when drafts, receipts or large text push
  // the content past the screen, so nothing below is out of reach.
  const emptyExpenses = tab === Tab.Expenses && listData.length === 0;

  if (group.isLoading) {
    return <GroupSkeleton />;
  }

  if (group.isError || !group.data) {
    return <GroupNotFound groupId={groupId} />;
  }

  const groupData = group.data;
  const isEvent = showsVendorTools(groupData.type);
  // Split groups wear the original photo hero; a household's ledger view keeps
  // the scenic shell.
  const classic = !hasHouseholdHome(groupData);
  const verdict = balanceVerdict(
    ledger.myBalance,
    {
      settlerName: ledger.familySettler ? nameOf(ledger.familySettler) : null,
      // Calm: only a family's own home says "your family"; a trip says "you".
      forFamily: calm ? ledger.forFamily && hasHouseholdHome(groupData) : ledger.forFamily,
    },
    t,
  );
  // The Vendors tab is Event-only; a stale selection on a group that is not one
  // falls back to Expenses rather than an empty body.
  const activeTab = tab === Tab.Vendors && !isEvent ? Tab.Expenses : tab;
  const currency = groupData.default_currency;
  // The two sync states that still earn an inline card, because both need a
  // decision the header glyph cannot offer: a change the server refused, and a
  // change that has stopped retrying (which also blocks everything queued
  // behind it in this group — see `deadLettered` / `nextBatch` in @waves/core).
  const stalledHere =
    twoStepRequired.includes(groupId) ||
    rejected.some((item) => item.groupId === groupId) ||
    deadLettered(queue.filter((item) => item.groupId === groupId)).length > 0;
  const pendingForMe = awaitingMyConfirm(settlements.data ?? [], ledger);
  // The other side of the same coin: settlements I said I made that the payee
  // has not yet confirmed. These earn their own card so the payer has somewhere
  // to attach a payment proof — and simply to be told their claim is in flight,
  // which the app never acknowledged before.
  const pendingByMe = (settlements.data ?? []).filter(
    (settlement) =>
      settlement.status === 'initiated' && settlement.from_member_id === ledger.myMemberId,
  );

  // The overflow: the same three-dot dropdown the dashboard uses, not a bottom
  // sheet, so the two headers behave alike. Planner only appears where there is
  // a trip to plan; a flatshare has no use for the row.
  // The one-time trip nudge: a trip opened straight from create, with no dates
  // on it yet, until it is dismissed. Dates being the tell — a dated trip was
  // already planned at create, and a nudge would be noise.
  const showTripNudge =
    welcome === 'trip' && groupData.type === 'trip' && !groupData.start_date && !tripNudgeDismissed;

  // An import into this group under way (or just finished) shows its banner here.
  const importHere = importProgress.phase !== 'idle' && importProgress.targetGroupId === groupId;
  // Importing is a bulk write: not into the demo, not as a guest past the trial,
  // and not by somebody who has left the group.
  const canImport =
    !groupData.isDemo &&
    (guestGuard.gate?.canWrite ?? true) &&
    (members.data ?? []).some((member) => isViewer(member, viewerId) && !member.left_at);

  // Whether the list header has any card in it — it keeps its section gap
  // below only when it does, so an empty header adds nothing under the tabs.
  const hasHeaderCards =
    voiceNew > 0 ||
    importHere ||
    groupData.isDemo === true ||
    stalledHere ||
    groupDrafts.length > 0 ||
    showTripNudge ||
    (isPool && tab === Tab.Expenses) ||
    (openReceipts.data?.length ?? 0) > 0 ||
    pendingByMe.length > 0;

  // Sections, top to bottom: people · money views · voice · data in/out · settings ·
  // destructive. `section` draws a divider between them (docs/design-standard.md).
  const menuItems: OverflowMenuItem[] = [
    // The calm screens have no segmented tabs: the views live here.
    ...(calm
      ? (
          [
            { icon: 'receipt-outline', label: t.expenses, tab: Tab.Expenses },
            ...(isEvent
              ? [
                  {
                    icon: 'storefront-outline',
                    label: t.eventOrganizer.vendorsTab,
                    tab: Tab.Vendors,
                  },
                ]
              : []),
            { icon: 'swap-horizontal-outline', label: t.balances, tab: Tab.Balances },
            ...(hasHouseholdHome(groupData)
              ? []
              : [
                  { icon: 'time-outline', label: t.timeline.viewTimeline, tab: Tab.Timeline },
                  { icon: 'map-outline', label: t.timeline.viewMap, tab: Tab.Map },
                ]),
          ] as { icon: OverflowMenuItem['icon']; label: string; tab: Tab }[]
        ).map(({ icon, label, tab: next }) => ({
          icon,
          label,
          onPress: () => setTab(next),
          section: 'views',
        }))
      : []),
    // The hero's QR used to open this; the hero's corner is Activity now.
    {
      icon: 'qr-code-outline',
      label: t.people.inviteTitle,
      route: `/group/${groupId}/invite`,
      section: 'people',
    },
    {
      icon: 'people-outline',
      label: t.members,
      route: `/group/${groupId}/members`,
      section: 'people',
    },
    // The old hero had only "Add expense" on the photo; Scan and Settle up live
    // here (Remind is on each Balances row).
    ...(classic
      ? [
          {
            icon: 'scan-outline',
            label: t.scanBill,
            onPress: () => router.push(`/capture?scan=${Date.now()}&targetGroupId=${groupId}`),
            section: 'money',
          } as OverflowMenuItem,
          {
            icon: 'cash-outline',
            label: t.homeDash.settleUp,
            onPress: () => setTab(Tab.Balances),
            section: 'money',
          } as OverflowMenuItem,
        ]
      : []),
    {
      icon: 'pie-chart-outline',
      label: t.spending,
      route: `/group/${groupId}/insights`,
      section: 'money',
    },
    ...(isPool
      ? [
          {
            icon: 'wallet-outline',
            label: t.household.budgetMenu,
            route: `/group/${groupId}/budget`,
            section: 'money',
          } as OverflowMenuItem,
        ]
      : []),
    ...(!GROUP_REPEAT_HIDDEN || isPool || repeatingRules.length > 0
      ? [
          {
            icon: 'repeat-outline',
            label: t.groupRecurring.rowNone,
            route: `/group/${groupId}/recurring`,
            section: 'money',
          } as OverflowMenuItem,
        ]
      : []),
    // The day-by-day plan screen stays unadvertised (#935); a trip's recap and budget are its two views.
    ...(groupData.type === 'trip'
      ? [
          {
            icon: 'stats-chart-outline',
            label: t.tripInsights.recap,
            route: `/group/${groupId}/recap`,
            section: 'money',
          } as OverflowMenuItem,
          {
            icon: 'wallet-outline',
            label: t.tripInsights.budget,
            route: `/group/${groupId}/budget`,
            section: 'money',
          } as OverflowMenuItem,
        ]
      : []),
    {
      icon: voiceDefaultId === groupId ? 'mic-off-outline' : 'mic-outline',
      label: voiceDefaultId === groupId ? t.spaces.removeDefault : t.spaces.makeDefault,
      onPress: () => setVoiceDefault(voiceDefaultId === groupId ? null : groupId),
      section: 'voice',
    },
    ...(canImport
      ? [
          {
            icon: 'cloud-upload-outline',
            label: t.groupImport.menu,
            route: `/group/${groupId}/import`,
            section: 'data',
          } as OverflowMenuItem,
        ]
      : []),
    {
      icon: 'download-outline',
      label: t.groupExport.menu,
      route: `/group/${groupId}/export`,
      section: 'data',
    },
    {
      icon: 'settings-outline',
      label: t.group.settings,
      route: `/group/${groupId}/settings`,
      section: 'settings',
    },
    // The demo's own way out, reachable from the same menu as everything
    // else about the group — not only from the banner, which a person may
    // have already scrolled past.
    ...(groupData.isDemo
      ? [
          {
            icon: 'flask-outline',
            label: t.demo.removeAction,
            onPress: () => void removeDemo(),
            tone: 'danger',
            section: 'danger',
          } as OverflowMenuItem,
        ]
      : []),
  ];

  const monthChoices = monthKeys.map((key) => ({
    key,
    label: monthFmtWithYear.format(monthDate(key)),
  }));
  const filterCount = (scope !== 'all' ? 1 : 0) + (activeMonth ? 1 : 0) + (byPerson ? 1 : 0);
  const pill = filterPillText(
    [
      scope === 'mine' ? t.group.filterMine : scope === 'others' ? t.group.filterOthers : null,
      activeMonth ? monthFmtShort.format(monthDate(activeMonth)) : null,
      byPerson ? t.group.viewByPerson : null,
    ],
    t.group.filterTitle,
  );

  // A month heading or an expense row. Headings carry the between-section gap the
  // ScrollView used to give for free; the first item needs none, its space comes
  // from the header block above it. The row itself is a memoized component fed
  // only stable props, so a recycled cell that lands on the same expense does no
  // work — the allocation and re-render both moved out of the hot fling path.
  const renderFeedItem = ({ item, index }: { item: FeedItem; index: number }) => {
    if (isSettleItem(item)) return <SettleItemRow item={item} flowRef={settleFlowRef} />;
    if (item.kind === 'ad')
      return (
        <AdSlot handle={adHandle} format="native" slot={item.slot} rowGap={theme.spacing.sm} />
      );
    if (item.kind === 'month') {
      return (
        <Text
          variant="micro"
          tone="muted"
          style={{
            marginTop: index === 0 ? 0 : theme.spacing.lg,
            marginBottom: theme.spacing.xs,
            fontWeight: '600',
          }}
        >
          {calm
            ? t.calmScreens.groupLatest.toLocaleUpperCase(locale)
            : monthLabel(monthFmtWithYear, monthFmtWithYear, item.date)}
        </Text>
      );
    }
    if (item.kind === 'person') {
      const key = payerKey(item.memberId);
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: item.expanded }}
          onPress={() =>
            setOpenPayers((prev) => {
              const next = new Set(prev);
              if (!next.delete(key)) next.add(key);
              return next;
            })
          }
          style={{
            marginTop: index === 0 ? 0 : theme.spacing.sm,
            marginBottom: theme.spacing.xs,
            minHeight: 44,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
          }}
        >
          <Ionicons
            name="chevron-forward"
            size={iconSize.sm}
            color={theme.color.textMuted}
            style={{ transform: [{ rotate: item.expanded ? '90deg' : '0deg' }] }}
          />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontWeight: '600' }}>
            {nameOf(item.memberId)}
          </Text>
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            {plural(locale, item.count, t.group.billCount)}
          </Text>
          <Text style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
            {formatParts({ minor: item.total, currency }, { locale, trimZeros: true }).text}
          </Text>
        </Pressable>
      );
    }
    if (item.kind === 'expense') {
      return (
        <ExpenseFeedRow
          expense={item.expense}
          mark={item.mark}
          isFirst={item.isFirst}
          isLast={item.isLast}
          myMemberId={ledger.myMemberId}
          groupId={groupId}
          groupCurrency={currency}
          locale={locale}
          dateFmt={dateFmt}
          dateFmtWithYear={dateFmtWithYear}
          t={t}
          theme={theme}
          nameOf={nameOf}
          forName={forNames.get(item.expense.id) ?? null}
          onRowMenu={openRowMenu}
          calm={calm}
        />
      );
    }
    const balanceBody = (member: MemberRow, balance: bigint): React.JSX.Element => {
      // The name the row is allowed to say — already masked for a blocked
      // person, and it travels with the tap so the destination opens under the
      // same mask rather than flashing the real name while it loads.
      const shownName = memberNameFor(member, {
        viewerId,
        blocked: blockedIds,
        someone: t.misc.someone,
        leftLabel: t.misc.memberLeft,
      });
      const personKey = personKeyFor(member);
      const owesViewer = settleFlow.split.owesMe.some(
        (transfer) => transfer.from === member.id && transfer.currency === currency,
      );
      const canRemind = canRemindFromBalanceRow({
        balance,
        memberId: member.id,
        myMemberId: ledger.myMemberId,
        owesViewer,
      });
      // What a screen reader hears once the row is one button: who, then the
      // amount in the words `MoneyText` would have spoken on its own, then —
      // for a guest — that they have not joined. Making the row accessible
      // groups its text, so anything worth hearing has to be said here.
      const rowLabel = [
        shownName,
        spokenRowBalance(
          balance,
          member.id === ledger.myMemberId,
          shownName,
          format(money(balance < 0n ? -balance : balance, currency as CurrencyCode), { locale }),
          {
            own: moneyAccessibilityLabel(
              { minor: balance, currency },
              directionForViewer(balance, true),
              copyFor(locale).money,
              { locale },
            ),
            isOwed: t.expense.rowOwed,
            owes: t.expense.rowOwes,
            square: t.expense.rowSquare,
          },
        ),
        isGhost(member) ? t.notJoinedYet : '',
      ]
        .filter(Boolean)
        .join('. ');
      // Flat row: the money meaning is the sign on the amount and its
      // "you are owed / you owe" label, not the row's colour.
      const row = (
        <Row
          style={{
            gap: theme.spacing.md,
            alignItems: 'center',
            paddingVertical: theme.spacing.sm,
            paddingHorizontal: theme.spacing.md,
            backgroundColor:
              member.id === ledger.myMemberId ? theme.color.brandSoft : theme.color.surface,
            borderRadius: theme.radius.md,
            marginHorizontal: theme.spacing.sm,
          }}
        >
          <PersonAvatar
            member={member}
            name={displayName(member, null, blockedIds, t.misc.someone)}
            ghost={isGhost(member) || isBlockedMember(member, blockedIds)}
            size={36}
          />
          {/* The name gets the row's width. It used to share its line with an
              admin badge while the Remind chip and the amount sat beside it,
              which left "Renn…" of "Renny Benita". Who is an admin is a
              Members-screen fact, not a balance; Remind sits under the amount. */}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="subheading" numberOfLines={1}>
              {member.id === ledger.myMemberId ? t.comments.you : shownName}
            </Text>
            <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {isGhost(member)
                  ? t.notJoinedYet
                  : isBlockedMember(member, blockedIds)
                    ? // A payment handle carries a name, an address or a phone
                      // number — masked for a blocked person.
                      deviceSupportsUpi()
                      ? t.misc.noUpiYet
                      : t.misc.noPaymentYet
                    : // `payableAt`, not `member.vpa ?? profile.default_vpa`: the
                      // rail pair is where a handle lives now, and reading only
                      // the old column showed a dash to everybody whose handle is
                      // a Pix key, a PayID or a Venmo name. With none, words
                      // rather than a bare dash that read as missing data.
                      // Joined but no handle yet: not "Not on Waves yet".
                      (payableAt(member)?.handle ??
                      (deviceSupportsUpi() ? t.misc.noUpiYet : t.misc.noPaymentYet))}
              </Text>
            </Row>
          </View>
          <Row style={{ gap: theme.spacing.sm, alignItems: 'center' }}>
            <View style={{ alignItems: 'flex-end', gap: theme.spacing.xs }}>
              <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
                {/* Owed to you reads in the brand colour, what you owe in the
                    negative one. */}
                <MoneyText
                  amount={balance < 0n ? -balance : balance}
                  currency={currency}
                  locale={locale}
                  mode="plain"
                  fadeFraction={false}
                  tone={
                    directionForViewer(balance, member.id === ledger.myMemberId) ===
                    BalanceDirection.OwedToYou
                      ? 'brand'
                      : undefined
                  }
                />
                {member.pending ? <PendingMark /> : null}
              </Row>
              <Text variant="caption" tone="muted">
                {
                  t.misc[
                    memberBalanceStatus(
                      balance,
                      member.id === ledger.myMemberId,
                      settleFlow.split.owesMe.some((transfer) => transfer.from === member.id),
                    )
                  ]
                }
              </Text>
              {/* Somebody who owes the group money can be nudged from the row
                  that says so, the way Friends already does. Ghosts have nowhere
                  to send it. Touch keeps the visible chip; screen readers get the
                  same affordance as a custom action on the row below, because a
                  nested accessible button can be hidden by an accessible parent. */}
              {/* The bell on the payments card above already reminds anyone in
                  "owes you"; the chip stays only where that card has no row. */}
              {canRemind ? (
                <RemindChip
                  quiet={settleFlow.split.owesMe.some((transfer) => transfer.from === member.id)}
                  groupId={groupId}
                  member={member}
                  currency={currency}
                  amount={-balance}
                  name={shownName}
                  groupName={groupLabel(groupData, members.data, viewerId)}
                  joinToken={groupData.join_token ?? null}
                  requested={a11yRemindId === member.id}
                  onRequestHandled={clearA11yRemind}
                />
              ) : null}
            </View>
            {/* A fixed slot at the trailing edge, on every row whether or not it
                leads anywhere, so the amounts stay in one column instead of
                sliding left on the rows that have no chevron. The glyph itself
                flips with the writing direction. */}
            <View style={{ width: iconSize.md, alignItems: 'center' }}>
              {personKey ? (
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={iconSize.md}
                  color={theme.color.textFaint}
                />
              ) : null}
            </View>
          </Row>
        </Row>
      );
      return (
        <>
          {personKey ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={rowLabel}
              accessibilityHint={t.people.seeSharedGroups}
              accessibilityActions={
                canRemind ? [{ name: 'remind', label: t.people.remind }] : undefined
              }
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'remind') {
                  // The same channel sheet the chip opens.
                  setA11yRemindId(member.id);
                }
              }}
              onPress={() =>
                router.push(
                  `/friends/person/${encodeURIComponent(personKey)}?name=${encodeURIComponent(
                    shownName,
                  )}` as never,
                )
              }
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              {row}
            </Pressable>
          ) : (
            row
          )}
        </>
      );
    };
    const balanceHeading = (
      <>
        {item.key === firstBalanceKey ? (
          <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
            <SectionHeader title={t.group.everyonesBalance} />
            <Row
              style={{ gap: theme.spacing.xs, flexWrap: 'wrap', justifyContent: 'space-between' }}
            >
              {familiesOn ? (
                <PillButton
                  label={lens === 'families' ? t.families.byFamily : t.families.byPerson}
                  onPress={() => void pickLens()}
                />
              ) : (
                <View />
              )}
              {lensLedger.transfers.length > 1 ? (
                <Pressable
                  hitSlop={{ top: 4, bottom: 4 }}
                  accessibilityRole="button"
                  onPress={() => router.push(`/group/${groupId}/simplify`)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 36,
                    paddingHorizontal: theme.spacing.sm,
                    maxWidth: '100%',
                    borderRadius: theme.radius.pill,
                    backgroundColor: theme.color.brand,
                  }}
                >
                  <Ionicons name="swap-horizontal" size={16} color={theme.color.onBrand} />
                  <Text
                    variant="caption"
                    tone="onBrand"
                    numberOfLines={1}
                    style={{ fontWeight: '700', flexShrink: 1 }}
                  >
                    {t.whoPaysWhom}
                  </Text>
                </Pressable>
              ) : null}
            </Row>
          </View>
        ) : null}
      </>
    );
    if (item.kind === 'family') {
      // Mine when the viewer is one of its people; otherwise it is another family's balance.
      const mine = item.members.some((member) => member.id === ledger.myMemberId);
      const toggle = () =>
        setOpenFamilies((current) => {
          const next = new Set(current);
          if (next.has(item.id)) next.delete(item.id);
          else next.add(item.id);
          return next;
        });
      return (
        <BalanceCard theme={theme}>
          {balanceHeading}
          <Row
            style={{
              gap: theme.spacing.md,
              alignItems: 'center',
              padding: theme.spacing.md,
            }}
          >
            <RowTile tint={theme.color.brandSoft}>
              <Text style={{ fontSize: 22 }}>{familyEmoji(item.members.length)}</Text>
            </RowTile>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text variant="subheading" numberOfLines={1}>
                {item.name}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {plural(locale, item.members.length, t.families.people)}
              </Text>
            </View>
            <MoneyText
              amount={item.balance}
              currency={currency}
              locale={locale}
              mode="balance"
              tone={
                directionForViewer(item.balance, mine) === BalanceDirection.OwedToYou
                  ? 'brand'
                  : undefined
              }
            />
            <Pressable
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ expanded: item.expanded }}
              accessibilityLabel={`${item.name}. ${spokenRowBalance(
                item.balance,
                mine,
                item.name,
                format(
                  money(item.balance < 0n ? -item.balance : item.balance, currency as CurrencyCode),
                  {
                    locale,
                  },
                ),
                {
                  own: moneyAccessibilityLabel(
                    { minor: item.balance, currency },
                    balanceDirection(item.balance),
                    copyFor(locale).money,
                    { locale },
                  ),
                  isOwed: t.expense.rowOwed,
                  owes: t.expense.rowOwes,
                  square: t.expense.rowSquare,
                },
              )}`}
              onPress={toggle}
              style={({ pressed }) => ({
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brandSoft,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons
                name={item.expanded ? 'chevron-up' : 'chevron-down'}
                size={iconSize.sm}
                color={theme.color.brand}
              />
            </Pressable>
          </Row>
          {item.expanded ? (
            <View
              style={{
                marginHorizontal: theme.spacing.md,
                marginBottom: theme.spacing.md,
                marginTop: 0,
                paddingStart: theme.spacing.sm,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.surfaceMuted,
                overflow: 'hidden',
              }}
            >
              {item.members.map((member) => (
                <View key={member.id}>
                  {
                    <View
                      style={{
                        height: 1,
                        marginHorizontal: theme.spacing.md,
                        backgroundColor: theme.color.border,
                      }}
                    />
                  }
                  {balanceBody(member, ledger.balances.get(member.id) ?? 0n)}
                </View>
              ))}
            </View>
          ) : null}
        </BalanceCard>
      );
    }
    if (item.kind === 'balance') {
      return (
        <BalanceCard theme={theme} isFirst={item.isFirst} isLast={item.isLast}>
          {balanceHeading}
          {balanceBody(item.member, item.balance)}
        </BalanceCard>
      );
    }
    return null;
  };

  const tabsBlock = (
    <View
      style={{
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.xs,
        gap: theme.spacing.xs,
      }}
    >
      <SegmentedPills<Tab>
        value={activeTab}
        onChange={(next) => {
          listRef.current?.scrollToOffset({ offset: 0, animated: false });
          // Timeline and Map are not this list, so the hero must be whole there.
          scrollY.set(0);
          setTab(next);
        }}
        options={[
          { value: Tab.Expenses, label: t.expenses, icon: 'receipt-outline' as const },
          ...(isEvent
            ? [
                {
                  value: Tab.Vendors,
                  label: t.eventOrganizer.vendorsTab,
                  icon: 'storefront-outline' as const,
                },
              ]
            : []),
          { value: Tab.Balances, label: t.balances, icon: 'swap-horizontal-outline' as const },
          // A couple's or family's home has no balance timeline or map.
          ...(hasHouseholdHome(groupData)
            ? []
            : [
                {
                  value: Tab.Timeline,
                  label: t.timeline.viewTimeline,
                  icon: 'time-outline' as const,
                },
                { value: Tab.Map, label: t.timeline.viewMap, icon: 'map-outline' as const },
              ]),
        ]}
      />
    </View>
  );

  const drillLabel = drill
    ? [
        drill.uncategorized
          ? t.personalHome.uncategorized
          : (t.categories[drill.category as keyof typeof t.categories] ?? drill.category),
        drill.from && drill.to
          ? drill.from === drill.to
            ? drill.from
            : `${drill.from} – ${drill.to}`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  // The filter and search ride in the list header, so they scroll away with the rows.
  const searchRow = (
    <>
      {activeTab === Tab.Expenses && visibleExpenses.length > 0 ? (
        <ExpenseFilterBar
          filterCount={filterCount}
          filterLabel={pill.active ? `${t.group.filterTitle}: ${pill.text}` : t.group.filterTitle}
          onOpenFilter={() => setFilterOpen(true)}
          searchLabel={t.group.searchExpenses}
          clearSearchLabel={t.group.clearExpenseSearch}
          query={query}
          onQuery={setQuery}
        />
      ) : null}
      {activeTab === Tab.Expenses && drill ? (
        <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.sm }}>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            <FilterChip
              label={drillLabel}
              clearLabel={t.entry.clear}
              onClear={() => setDismissedDrill(ledgerDrillKey(arrivedDrill))}
            />
          </Row>
        </View>
      ) : null}
    </>
  );
  const ratesRow = (
    <>
      {activeTab === Tab.Balances ? (
        // Foreign bills saved without a rate hide their conversion; this
        // only appears while there are some, with the fix one tap away.
        <View style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm }}>
          <MissingRatesCard groupId={groupId} />
        </View>
      ) : null}
    </>
  );
  const filterBlock = (
    <>
      {searchRow}
      {ratesRow}
    </>
  );

  const renderList = ({
    onScroll,
    collapse,
    headerHeight = 0,
    top,
  }: {
    onScroll?: ComponentProps<typeof AnimatedFlashList>['onScroll'];
    /** Folds the pinned hero as this list scrolls (a Reanimated handler). */
    collapse?: typeof collapseScroll;
    /** With `collapse`: the room the floating header takes above the first row. */
    headerHeight?: number;
    top: ReactNode;
  }) => {
    const List = collapse ? ReanimatedFlashList : AnimatedFlashList;
    return (
      <View style={{ flex: 1 }}>
        {/* The header menu and the month menu live at the screen's root,
            not in the list header, so they open from every tab. */}
        {settleFlow.loading ? null : <SettleConfirm flow={settleFlow} />}
        <OverflowMenu
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          items={menuItems}
          anchor={menuAnchor.anchor}
        />
        <OverflowMenu
          visible={rowMenuOpen}
          onClose={() => setRowMenuOpen(false)}
          items={rowMenuItems}
          anchor={rowMenu?.anchor ?? null}
        />
        <ExpenseFilterSheet
          visible={filterOpen}
          onClose={() => setFilterOpen(false)}
          scope={scope}
          months={monthChoices}
          month={activeMonth}
          byPerson={byPerson}
          onApply={(next) => {
            setScope(next.scope);
            setMonthKey(next.month);
            setByPerson(next.byPerson);
          }}
        />

        {/* The waves close the page above the tab bar on every tab, behind the
            content — rows and cards scroll over them. */}
        {classic && !calm ? <FooterWaves bottom={tabBarClearance - WAVES_TUCK} /> : null}
        {activeTab === Tab.Vendors ? (
          <>
            {top}
            {collapse ? <View style={{ height: headerHeight }} /> : null}
            <VendorsBody
              groupId={groupId}
              initialFilter={
                vendorFilter === 'due' || vendorFilter === 'overdue' ? vendorFilter : 'all'
              }
              today={todayInZone(groupData.time_zone ?? deviceTimeZone())}
            />
          </>
        ) : tab === Tab.Timeline || tab === Tab.Map ? (
          // This group's own timeline and map: the Timeline screen's list and
          // map, held to this group, each on its own tab rather than behind a
          // second switch inside one. They own their scrolling, so they take
          // the list's place rather than riding inside it. One instance for
          // both, so a date range or "only mine" set on one carries to the
          // other.
          <>
            {top}
            {collapse ? <View style={{ height: headerHeight }} /> : null}
            <TimelineBody
              lockedGroupId={groupId}
              fixedView={tab === Tab.Map ? 'map' : 'timeline'}
            />
          </>
        ) : !settled ? (
          <View style={{ flex: 1 }}>{top}</View>
        ) : (
          <>
            <List
              // Sort, filter and search swap rows under a scrolled list; FlashList v2's
              // default anchoring then chases a row and scrolls the screen away.
              maintainVisibleContentPosition={{ disabled: true }}
              ref={listRef}
              // Constrain list children to the same 18dp page gutters as the
              // header. FlashList's content padding alone doesn't constrain its
              // full-width header and cell children on Android.
              style={{ marginHorizontal: theme.spacing.lg }}
              // Bounce stays on: on iOS it is what pull-to-refresh pulls.
              bounces
              overScrollMode={emptyExpenses ? 'never' : 'auto'}
              data={listData}
              // Not the tab: switching tabs already hands `data` a different array,
              // and naming it here only made every mounted cell re-render a second
              // time for the same switch.
              //
              // A Balances row's destination is not in its `data` item — it comes
              // from who you are in this group and from the ghost merges on the
              // phone — so those go in here too, or a recycled row keeps whatever
              // tappability it was drawn with. `myMemberId` arrives a beat after
              // the members do, and a merge that syncs in mid-scroll only ever adds
              // a row, so its size is enough to notice one landing.
              extraData={`${locale}|${ledger.myMemberId ?? ''}|${mergePersonIds.size}|${theme.scheme}|${forNamesKey}|${calm}`}
              keyExtractor={(item) => item.key}
              onViewableItemsChanged={onViewableItemsChanged}
              getItemType={(item) => item.kind}
              renderItem={renderFeedItem}
              // Belt-and-suspenders on top of the allocation-light, memoized row:
              // render well beyond the viewport so a fast fling down a long ledger
              // never outruns recycling and flashes blank rows (default is 250px,
              // which a hard fling clears in a frame). ~2500px ≈ three dozen rows
              // ahead — cheap now that each row barely costs anything to draw, and
              // 1500 was still being outrun by a hard fling on a long ledger.
              drawDistance={2500}
              contentContainerStyle={{
                paddingBottom: clearance,
              }}
              showsVerticalScrollIndicator={false}
              onScroll={collapse ?? onScroll}
              scrollEventThrottle={16}
              refreshControl={
                <RefreshControl
                  refreshing={pull.refreshing}
                  onRefresh={pull.onRefresh}
                  tintColor={theme.color.brand}
                  progressViewOffset={collapse ? headerHeight : 0}
                />
              }
              ListHeaderComponent={
                <>
                  {/* The list pads its rows; the hero pads itself — cancel one so the
                          card is Home's width. */}
                  <View style={{ marginHorizontal: -theme.spacing.lg }}>{top}</View>
                  {collapse ? <View style={{ height: headerHeight }} /> : null}
                  {collapse ? ratesRow : filterBlock}
                  {/* Alerts, shared receipts and pending settlements — everything that
                  is about the group rather than about one tab. Sections use the same
                  `xl` gap above and below; departed rows own their bottom gap so
                  dismissed rows leave no space. */}
                  <View
                    style={{
                      // The balances heading is a header item too, but sits close
                      // above its rows rather than a whole section away.
                      paddingTop: tab === Tab.Expenses ? 0 : theme.spacing.xl,
                      marginBottom: hasHeaderCards
                        ? theme.spacing.xl
                        : tab === Tab.Balances
                          ? theme.spacing.sm
                          : 0,
                    }}
                  >
                    <DepartedExpensesBanner groupId={groupId} />
                    <KeyChangedBanner groupId={groupId} />
                    <View style={{ gap: theme.spacing.xl }}>
                      <ImportProgressBanner groupId={groupId} />
                      {/* The demo trip says what it is before anything else on the
              screen does — a banner, not a badge easy to miss on the way in,
              with the one action that ends it right there beside the words. */}
                      {groupData.isDemo ? (
                        <Row
                          style={{
                            gap: theme.spacing.sm,
                            alignItems: 'center',
                            backgroundColor: theme.color.warningSoft,
                            borderRadius: theme.radius.md,
                            paddingHorizontal: theme.spacing.md,
                            minHeight: 44,
                          }}
                        >
                          <Ionicons
                            name="flask-outline"
                            size={iconSize.md}
                            color={theme.color.warning}
                          />
                          <Text variant="caption" style={{ flex: 1 }}>
                            {t.demo.bannerTitle}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t.demo.removeAction}
                            hitSlop={8}
                            onPress={() => void removeDemo()}
                            style={({ pressed }) => ({
                              minHeight: 44,
                              justifyContent: 'center',
                              opacity: pressed ? 0.6 : 1,
                            })}
                          >
                            <Text variant="caption" tone="negative" style={{ fontWeight: '600' }}>
                              {t.demo.removeAction}
                            </Text>
                          </Pressable>
                        </Row>
                      ) : null}

                      {/* Share it: the household's month and its shared bills. */}
                      {isPool && tab === Tab.Expenses ? (
                        <View style={{ gap: theme.spacing.sm }}>
                          <HouseholdHome
                            groupId={groupId}
                            currency={currency}
                            spent={householdSpent}
                            budget={householdBudget.data?.amountMinor ?? null}
                            rules={repeatingRules}
                            nameOf={nameOf}
                            onWhoPaid={() => setTab(Tab.Balances)}
                            rentals={hasGroupRentals(group.data?.type) ? rentals : undefined}
                          />
                        </View>
                      ) : null}

                      <VoiceAddedStrip groupId={groupId} live={liveIds} />

                      {/* Only the banners that need a decision survive inline — they
              carry the retry / discard buttons the header glyph cannot. Offline,
              queued and in-flight now read from the glyph in the header,
              matching the dashboard. */}
                      {stalledHere ? <SyncBanner groupId={groupId} /> : null}

                      {/* Drafts kept for this group — money caught but not an expense
              yet, usually waiting on a rate. Above everything else on purpose:
              the only thing a draft needs is somebody to come back and finish
              it, and nobody comes back to a row below a month of expenses. */}
                      <GroupDrafts groupId={groupId} captures={groupDrafts} />

                      {/* The balance cross-check (ADR-004) used to raise a red card
            here. It no longer says anything: the ledger below is the source of
            truth, the disagreement was always this device holding a stale
            snapshot of the server's copy, and there was nothing the reader
            could do about it but doubt their own money. `useGroupLedger` now
            refetches and reports it to us instead. */}

                      {/* The one-time nudge to plan a fresh trip. Dates and budget were
            moved off the create screen to keep it short; this is where a trip
            gets offered them, once, on its own group. Later dismisses it for
            this visit; the param is gone next time regardless. */}
                      {showTripNudge ? (
                        <Card style={{ gap: theme.spacing.md }}>
                          <Row style={{ gap: theme.spacing.sm, alignItems: 'center' }}>
                            <Ionicons
                              name="airplane"
                              size={iconSize.md}
                              color={theme.color.brand}
                            />
                            <Text variant="subheading" style={{ flex: 1 }}>
                              {t.extras.tripWelcomeTitle}
                            </Text>
                          </Row>
                          <Text variant="caption" tone="muted">
                            {t.extras.tripWelcomeBody}
                          </Text>
                          <Row style={{ gap: theme.spacing.sm, flexWrap: 'wrap' }}>
                            <Button
                              label={t.extras.tripWelcomeAddDates}
                              size="sm"
                              onPress={() => router.push(`/group/${groupId}/settings`)}
                            />
                            <Button
                              label={t.extras.tripWelcomeSetBudget}
                              size="sm"
                              variant="secondary"
                              onPress={() => router.push(`/group/${groupId}/budget`)}
                            />
                            <Button
                              label={t.extras.tripWelcomeLater}
                              size="sm"
                              variant="ghost"
                              onPress={() => setTripNudgeDismissed(true)}
                            />
                          </Row>
                        </Card>
                      ) : null}

                      {/* A bill somebody at this table scanned and shared. Without this the
            second person has no way to reach it, and the claims CRDT is
            plumbing with no tap. */}
                      {(calm ? [] : (openReceipts.data ?? [])).map((receipt) => (
                        <Pressable
                          key={receipt.id}
                          accessibilityRole="button"
                          accessibilityLabel={fill(t.expense.splitBillA11y, {
                            merchant: receipt.parsed?.merchant ?? t.expense.aBill,
                          })}
                          onPress={() =>
                            router.push(`/group/${groupId}/itemize?receipt=${receipt.id}`)
                          }
                        >
                          <Card style={{ gap: theme.spacing.sm }}>
                            <Row style={{ gap: theme.spacing.sm }}>
                              <Ionicons
                                name="receipt-outline"
                                size={iconSize.md}
                                color={theme.color.brand}
                              />
                              <Text variant="subheading" style={{ flex: 1 }} numberOfLines={1}>
                                {receipt.parsed?.merchant ?? t.expense.aBill}
                              </Text>
                              <Ionicons
                                name={directionalIcon('chevron-forward')}
                                size={iconSize.md}
                                color={theme.color.textFaint}
                              />
                            </Row>
                            <Text variant="caption" tone="muted">
                              {receipt.claimed === 0
                                ? plural(locale, receipt.items, t.expense.receiptClaimedNone)
                                : fill(t.expense.receiptClaimedSome, {
                                    claimed: receipt.claimed,
                                    items: receipt.items,
                                  })}
                            </Text>
                          </Card>
                        </Pressable>
                      ))}

                      {/* The "they paid you" claims now ride the hero deck above as
                  swipeable slides (confirm / reject up there), so the body no
                  longer carries a full-page confirmation card. */}

                      {/* My own recorded payments, waiting on the payee. The place to
                  back the claim with a screenshot, and an acknowledgement that
                  it is in flight. */}
                      {pendingByMe.map((settlement) => (
                        <PendingPaymentCard
                          key={settlement.id}
                          groupId={groupId}
                          groupName={groupLabel(groupData, members.data, viewerId)}
                          settlement={settlement}
                          payee={lookup.get(settlement.to_member_id)}
                          payeeName={nameOf(settlement.to_member_id)}
                          locale={locale}
                        />
                      ))}
                      {/* Settle up is the top of Balances, not a tab: the payments to
                        make or receive come first, then everyone's balance. */}
                    </View>
                  </View>
                </>
              }
              ListFooterComponent={
                calm && tab === Tab.Expenses && (openReceipts.data?.length ?? 0) > 0 ? (
                  <View style={{ gap: theme.spacing.xs, paddingTop: theme.spacing.lg }}>
                    <CalmLabel
                      title={plural(
                        locale,
                        openReceipts.data?.length ?? 0,
                        t.calmScreens.groupBillsToSplit,
                      )}
                    />
                    <ListCard>
                      {(openReceipts.data ?? []).map((receipt, i) => (
                        <ListItem
                          key={receipt.id}
                          position={
                            (openReceipts.data?.length ?? 0) === 1
                              ? 'only'
                              : i === 0
                                ? 'first'
                                : i === (openReceipts.data?.length ?? 0) - 1
                                  ? 'last'
                                  : 'middle'
                          }
                          onPress={() =>
                            router.push(`/group/${groupId}/itemize?receipt=${receipt.id}`)
                          }
                          accessibilityLabel={fill(t.expense.splitBillA11y, {
                            merchant: receipt.parsed?.merchant ?? t.expense.aBill,
                          })}
                          title={receipt.parsed?.merchant ?? t.expense.aBill}
                          subtitle={
                            receipt.claimed === 0
                              ? plural(locale, receipt.items, t.expense.receiptClaimedNone)
                              : fill(t.expense.receiptClaimedSome, {
                                  claimed: receipt.claimed,
                                  items: receipt.items,
                                })
                          }
                        />
                      ))}
                    </ListCard>
                  </View>
                ) : tab === Tab.Balances && !settleFlow.loading ? (
                  <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
                    <SettleHistory flow={settleFlow} />
                  </View>
                ) : null
              }
              ListEmptyComponent={
                tab === Tab.Expenses && !showEmptyAddCta(visibleExpenses.length) ? (
                  <Text tone="muted" style={{ textAlign: 'center', paddingTop: theme.spacing.xl }}>
                    {t.group.noExpenseMatches}
                  </Text>
                ) : tab === Tab.Expenses && showEmptyAddCta(visibleExpenses.length) ? (
                  // An empty list that only describes itself leaves the one thing to
                  // do on the screen to a floating button in the corner. The way out
                  // of an empty state belongs inside it.
                  <EmptyStateCta
                    title={t.nothingYet}
                    body={t.nothingYetBody}
                    action={t.addExpense}
                    onAdd={() => router.push(`/group/${groupId}/add-expense`)}
                    secondary={
                      // Alone in the group, the next step is people, not a file.
                      canImport && (members.data ?? []).filter((m) => !m.left_at).length <= 1
                        ? {
                            label: t.people.inviteTitle,
                            onPress: () => router.push(`/group/${groupId}/invite`),
                          }
                        : canImport
                          ? {
                              label: t.groupImport.emptyLink,
                              onPress: () => router.push(`/group/${groupId}/import`),
                            }
                          : undefined
                    }
                  />
                ) : null
              }
            />
            {showNewPill ? (
              <Pressable
                onPress={() =>
                  void listRef.current?.scrollToIndex({
                    index: Math.min(firstNewIndex, listData.length - 1),
                    animated: true,
                    viewOffset: theme.spacing.lg,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${fill(t.expense.fresh.count, { n: String(newCount) })}. ${t.expense.fresh.jump}`}
                hitSlop={8}
                style={{
                  position: 'absolute',
                  top: theme.spacing.sm,
                  alignSelf: 'center',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 999,
                  backgroundColor: UNREAD_GREEN,
                }}
              >
                <Ionicons name="arrow-down" size={12} color="#052E16" />
                <Text variant="micro" style={{ color: '#052E16', fontWeight: '700' }}>
                  {fill(t.expense.fresh.count, { n: String(newCount) })}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    );
  };

  // The claims waiting on you, as a card to the review screen (the household and the calm screens).
  const pendingTop =
    pendingForMe.length > 0 ? (
      <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${plural(locale, pendingForMe.length, t.group.peopleSaidPaid)}. ${fill(t.group.reviewClaims, { count: pendingForMe.length })}`}
          onPress={() => router.push(`/group/${groupId}/pending`)}
        >
          <Card>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <Text numberOfLines={2} style={{ flex: 1, fontWeight: '600' }}>
                {plural(locale, pendingForMe.length, t.group.peopleSaidPaid)}
              </Text>
              <Text tone="brand" style={{ fontWeight: '700' }}>
                {fill(t.group.reviewClaims, { count: pendingForMe.length })}
              </Text>
            </Row>
          </Card>
        </Pressable>
      </View>
    ) : null;

  // A household's ledger wears its Home's dashboard, like every household bar tab: the
  // Expenses | Balances switch rides on the photo, the rows scroll under it.
  if (!classic) {
    return (
      <HouseholdTabScreen
        groupId={groupId}
        title={t.personal.nav.transactions}
        icon="swap-horizontal"
        actions={[
          {
            key: 'search',
            icon: 'search-outline',
            label: t.group.searchExpenses,
            onPress: () => setTab(Tab.Expenses),
          },
          {
            key: 'add',
            icon: 'add',
            label: t.personal.addExpense,
            onPress: () => router.push(`/group/${groupId}/add-expense` as never),
          },
        ]}
        card={() => <View style={{ marginHorizontal: -theme.spacing.lg }}>{tabsBlock}</View>}
        list={({ onScroll, top }) =>
          renderList({
            onScroll,
            top: (
              <>
                {top}
                {pendingTop}
              </>
            ),
          })
        }
      />
    );
  }

  // The calm Expenses screen: the same tabs, filters, rows and menus under a quiet header, with
  // your balance and Add expense where the photo hero was. No hero, so nothing collapses.
  if (calm) {
    return (
      <CalmScreen>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
        {renderList({
          top: (
            <>
              <GroupCalmHeader
                groupId={groupId}
                group={groupData}
                members={members.data ?? []}
                profileId={viewerId}
                spend={isPool ? undefined : ledger.spend}
                pendingForMe={pendingForMe.length}
                menuItems={menuItems}
              />
              <GroupCalmBalance
                group={groupData}
                members={members.data ?? []}
                spend={isPool ? undefined : ledger.spend}
                currency={ledger.myCurrency}
                balance={ledger.myBalance}
                verdict={verdict}
              />
              <GroupCalmPlan
                transfers={[
                  ...settleFlow.split.owesMe.map((x) => ({ ...x, memberId: x.from, owed: true })),
                  ...settleFlow.split.iOwe.map((x) => ({ ...x, memberId: x.to, owed: false })),
                ].map((x) => ({
                  key: `${x.from}|${x.to}|${x.currency}`,
                  memberId: x.memberId,
                  owed: x.owed,
                  amount: x.amount,
                  currency: x.currency,
                }))}
                nameOf={(memberId) => settleFlow.nameOf(memberId, true)}
                onRecord={() => setTab(Tab.Balances)}
              />
              {pendingTop}
            </>
          ),
        })}
      </CalmScreen>
    );
  }

  return (
    <Screen edges={[]}>
      {/* The hero runs dark under the status bar; force light icons for it. */}
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        <CollapsingHeader
          scrollY={scrollY}
          range={range}
          slim={
            <GroupSlimBar
              groupId={groupId}
              group={groupData}
              name={groupData.name?.trim() || groupLabel(groupData, members.data ?? [], viewerId)}
              currency={ledger.myCurrency}
              myBalance={ledger.myBalance}
              verdict={verdict}
            />
          }
          hero={
            <GroupHero
              groupId={groupId}
              group={groupData}
              members={members.data ?? []}
              profileId={viewerId}
              currency={ledger.myCurrency}
              myBalance={ledger.myBalance}
              verdict={{ label: verdict, showAmount: ledger.familySettler === null }}
              convertedFrom={ledger.myCurrency === currency ? ledger.convertedFrom : []}
              pending={ledger.pending}
              pendingForMe={pendingForMe}
              nameOf={nameOf}
              spend={isPool ? undefined : ledger.spend}
              spendForFamily={ledger.spendForFamily}
              leftOwing={leftWithBalance(everyone.data ?? [], ledger.balances)}
              menuButtonRef={menuAnchor.ref}
              onOpenMenu={() => menuAnchor.open(() => setMenuOpen(true))}
            />
          }
          sticky={
            <>
              {tabsBlock}
              {searchRow}
            </>
          }
        >
          {(headerHeight) => renderList({ top: null, collapse: collapseScroll, headerHeight })}
        </CollapsingHeader>
      </View>
    </Screen>
  );
}

/**
 * A Company group has no splits, balances or settle-up: its screen is the
 * company's own (a statement for an employee, a summary for an admin). Every
 * other group opens the ledger screen above, untouched.
 */
function GroupScreen() {
  const { id, view, tab } = useLocalSearchParams<{ id: string; view?: string; tab?: string }>();
  const { group } = useGroup(id ?? '');
  // A household's Home and its ledger are two screens on one route. Both stay mounted once
  // opened, so a bar switch between them is a visibility swap, not a rebuild.
  const showHome = hasHouseholdHome(group.data) && view !== 'ledger' && !tab;
  const [homeSeen, setHomeSeen] = useState(showHome);
  const [ledgerSeen, setLedgerSeen] = useState(!showHome);
  if (showHome && !homeSeen) setHomeSeen(true);
  if (!showHome && !ledgerSeen) setLedgerSeen(true);
  if (!COMPANIES_ENABLED && group.data?.type === GroupType.Company) return <Redirect href="/" />;
  if (group.data?.type === GroupType.Company) return <CompanyHome groupId={id ?? ''} />;
  // Couples, homes and pooled families open on the household home; the expense
  // list is `?view=ledger` (any `?tab=` link also lands there).
  if (!hasHouseholdHome(group.data)) return <LedgerGroupScreen />;
  const pane = (shown: boolean) => ({
    flex: 1,
    display: shown ? ('flex' as const) : ('none' as const),
  });
  return (
    <>
      {homeSeen ? (
        <View style={pane(showHome)}>
          <HouseholdScreen groupId={id ?? ''} />
        </View>
      ) : null}
      {ledgerSeen ? (
        <View style={pane(!showHome)}>
          <LedgerGroupScreen />
        </View>
      ) : null}
    </>
  );
}

export default withScenicGroup(GroupScreen);
