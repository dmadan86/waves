/**
 * One Ask Waves answer: the card for its intent (total, donut, progress, people,
 * rows, dated list, upsell, AI), the follow-up chips under it, and thumbs up or
 * down. The "AI" label appears only on an answer the model wrote; everything
 * else was worked out on the phone.
 *
 * Presentational: it draws the stored card and hands taps back. Theme tokens
 * only, `start`/`end` layout only, so dark mode and RTL need no special case.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, Chip, iconSize, ProgressBar, Row, Text, useTheme } from '@waves/ui';

import {
  AnswerLinks,
  CreditsBody,
  ExportBody,
  openAskRoute,
  TopupBody,
} from '@/components/ask/AskExtras';
import { ChatCard } from '@/components/chat/ChatCard';
import { CategoryBadge } from '@/components/Category';
import { Donut, RANK_COLORS, REST_COLOR } from '@/components/SpendingCharts';
import { ListCard, ListItem } from '@/components/standard';
import { fill, plural, useStrings } from '@/i18n';
import { EASE_OUT, staggerDelay } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';
import type { AskAnswerMessage, AskCard, AskCardLink, AskChipSpec } from '@/lib/ask/types';
import {
  answerParts,
  capitalizeFirst,
  changePercent,
  factTiles,
  localizeIsoDates,
} from '@/lib/askDisplay';
import { compactMoney, shortDate } from '@/lib/assistantAnswers';
import { router } from '@/lib/navigation';
import { askTileLabel } from '@/lib/spendingAsk/useSpendingAsk';
import { donutSlices } from '@/lib/spendingChart';
import { AskExpenseCard } from '@/components/ask/AskExpenseCard';
import { issueLinkNonce } from '@/lib/voiceLinkTrustPure';

/** Whether this card is arriving now (read once, as it mounts), for the parts that land one by one. */
const Arriving = createContext(false);

/** A part of a new answer: it rises in after `delay`. Already on screen, or reduced motion: still. */
function Arrive({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const arriving = useContext(Arriving);
  return (
    <Animated.View
      entering={arriving ? FadeInDown.duration(260).easing(EASE_OUT).delay(delay) : undefined}
    >
      {children}
    </Animated.View>
  );
}

export interface AskAnswerCardProps {
  message: AskAnswerMessage;
  /** The newest answer, just given: it plays its entrance once. */
  arriving?: boolean;
  /** A follow-up or a no-match chip was tapped. */
  onChip: (chip: AskChipSpec) => void;
  onFeedback: (value: 'up' | 'down') => void;
  /** Taps are ignored while an answer is being worked out. */
  busy: boolean;
  /** A top-up card's "Watch an ad". */
  onWatchAd?: () => void;
  /** A credits card's "Add credits". */
  onAddCredits?: () => void;
  /** An export card's "Share again". */
  onShareAgain?: () => void;
  /** Whether this build has the Kids screens (kids links are dropped without them). */
  kidsScreens?: boolean;
  /** A past day's answer: shown as it was, with no feedback to give. */
  readOnly?: boolean;
  /** Personal chat: a spoken expense is confirmed here instead of on the voice screen. */
  inlineExpense?: boolean;
  /** When this chat screen opened: answers before it are history, so an unsaved expense card is closed. */
  openedAt?: number;
}

function useMoney() {
  const { locale } = useStrings();
  return (minor: string, currency: string): string => {
    const value = BigInt(minor);
    const out = compactMoney(value < 0n ? -value : value, currency, locale);
    return value < 0n ? `−${out}` : out;
  };
}

function LinkButton({ link }: { link: AskCardLink }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={12}
      onPress={() => openAskRoute(link.pathname, link.params)}
      style={{ alignSelf: 'flex-start' }}
    >
      <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
        {`${link.label} ›`}
      </Text>
    </Pressable>
  );
}

function TotalBody({ card }: { card: Extract<AskCard, { kind: 'total' }> }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askChat;
  const money = useMoney();
  const change = card.change;
  const down = change !== null && change.pct < 0;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {card.amounts.map((a) => (
        <Text key={a.currency} variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
          {money(a.minor, a.currency)}
        </Text>
      ))}
      <Text>{card.text}</Text>
      {change ? (
        <Row
          style={{
            alignSelf: 'flex-start',
            alignItems: 'center',
            gap: theme.spacing.xs,
            backgroundColor:
              change.pct === 0
                ? theme.color.surfaceMuted
                : down
                  ? theme.color.positiveSoft
                  : theme.color.negativeSoft,
            borderRadius: theme.radius.pill,
            paddingVertical: theme.spacing.xs,
            paddingHorizontal: theme.spacing.sm,
          }}
        >
          {change.pct !== 0 ? (
            <Ionicons
              name={down ? 'arrow-down' : 'arrow-up'}
              size={iconSize.sm}
              color={down ? theme.color.incomeText : theme.color.expenseText}
            />
          ) : null}
          <Text variant="caption" style={{ fontWeight: '600' }}>
            {change.pct === 0
              ? fill(s.same, { period: change.period })
              : fill(down ? s.lower : s.higher, { n: Math.abs(change.pct), period: change.period })}
          </Text>
        </Row>
      ) : null}
    </View>
  );
}

function DonutBody({ card }: { card: Extract<AskCard, { kind: 'donut' }> }) {
  const theme = useTheme();
  const { t } = useStrings();
  const money = useMoney();
  const arriving = useContext(Arriving);
  const slices = donutSlices(
    card.slices.map((sl, i) => ({
      item: {
        key: sl.key || `none${i}`,
        color: sl.key === '__rest' ? null : (RANK_COLORS[i] ?? null),
      },
      value: Number(sl.minor),
    })),
    Number(card.total.minor),
  );
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Text>{card.text}</Text>
      <View style={{ alignItems: 'center' }}>
        <Donut
          size={140}
          sweep={arriving}
          slices={slices}
          centre={money(card.total.minor, card.total.currency)}
          caption={t.askChat.donutCaption}
        />
      </View>
      <View style={{ gap: theme.spacing.sm }}>
        {card.slices.map((sl, i) => (
          <Arrive key={sl.key || `none${i}`} delay={150 + staggerDelay(i)}>
            <Row
              accessible
              accessibilityLabel={`${sl.label}, ${money(sl.minor, card.total.currency)}, ${sl.percent}%`}
              style={{ alignItems: 'center', gap: theme.spacing.sm }}
            >
              <CategoryBadge
                category={sl.category}
                size={28}
                accent={sl.key === '__rest' ? REST_COLOR : (RANK_COLORS[i] ?? REST_COLOR)}
              />
              <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
                {sl.label}
              </Text>
              <Text variant="caption" tabular style={{ fontWeight: '600' }}>
                {money(sl.minor, card.total.currency)}
              </Text>
              <Text variant="micro" tone="muted" style={{ minWidth: 36, textAlign: 'right' }}>
                {`${sl.percent}%`}
              </Text>
            </Row>
          </Arrive>
        ))}
      </View>
    </View>
  );
}

function ProgressBody({ card }: { card: Extract<AskCard, { kind: 'progress' }> }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askChat;
  const money = useMoney();
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Text>{card.text}</Text>
      {card.lines.map((line) => {
        const limit = BigInt(line.limit);
        const spent = BigInt(line.spent);
        const remaining = BigInt(line.remaining);
        const ratio = limit > 0n ? Number((spent * 1000n) / limit) / 1000 : 0;
        return (
          <View key={line.currency} style={{ gap: theme.spacing.xs }}>
            <Row style={{ justifyContent: 'space-between', gap: theme.spacing.sm }}>
              <Text variant="heading" tabular>
                {remaining >= 0n
                  ? fill(s.budgetLeft, { amount: money(line.remaining, line.currency) })
                  : fill(s.budgetOver, { amount: money((-remaining).toString(), line.currency) })}
              </Text>
            </Row>
            <ProgressBar progress={Math.min(1, ratio)} animated={false} />
            <Text variant="caption" tone="muted">
              {fill(s.budgetSpent, {
                spent: money(line.spent, line.currency),
                limit: money(line.limit, line.currency),
              })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function PeopleBody({ card }: { card: Extract<AskCard, { kind: 'people' }> }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askChat;
  const money = useMoney();
  const personPath = (key: string, name: string): string =>
    `/friends/person/${encodeURIComponent(key)}?name=${encodeURIComponent(name)}`;
  const action: ViewStyle = { paddingVertical: theme.spacing.xs };
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text style={{ fontWeight: '700' }}>{card.text}</Text>
      <ListCard>
        {card.people.map((p, i) => {
          const net = BigInt(p.net);
          const theyOwe = net > 0n;
          return (
            <View key={`${p.key}:${p.currency}`}>
              <ListItem
                divider={i > 0}
                title={p.name}
                subtitle={theyOwe ? s.owesYou : s.youOwe}
                amount={money(net < 0n ? (-net).toString() : p.net, p.currency)}
                amountColor={theyOwe ? theme.color.incomeText : theme.color.expenseText}
                onPress={() => router.push(personPath(p.key, p.name) as never)}
              />
              <Row
                style={{
                  gap: theme.spacing.lg,
                  paddingHorizontal: theme.spacing.md,
                  paddingBottom: theme.spacing.sm,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${s.settleUp}, ${p.name}`}
                  hitSlop={12}
                  style={action}
                  onPress={() =>
                    router.push(
                      `/friends/person/${encodeURIComponent(p.key)}/settle?name=${encodeURIComponent(p.name)}` as never,
                    )
                  }
                >
                  <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
                    {s.settleUp}
                  </Text>
                </Pressable>
                {theyOwe ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${s.remind}, ${p.name}`}
                    hitSlop={12}
                    style={action}
                    onPress={() => router.push(personPath(p.key, p.name) as never)}
                  >
                    <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
                      {s.remind}
                    </Text>
                  </Pressable>
                ) : null}
              </Row>
            </View>
          );
        })}
      </ListCard>
    </View>
  );
}

function RowsBody({ card }: { card: Extract<AskCard, { kind: 'rows' }> }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const money = useMoney();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text>{card.text}</Text>
      <ListCard>
        {card.rows.map((row, i) => (
          <ListItem
            key={`${row.groupId ?? 'me'}:${row.id}`}
            divider={i > 0}
            title={row.title}
            subtitle={[row.sub, shortDate(row.date, locale)].filter(Boolean).join(' · ')}
            amount={money(row.minor, row.currency)}
            caption={row.share ? t.askResults.yourShare : undefined}
            chevron
            onPress={() =>
              row.groupId
                ? router.push(`/group/${row.groupId}/expense/${row.id}`)
                : router.push({ pathname: '/personal/entry', params: { id: row.id } })
            }
          />
        ))}
      </ListCard>
      {card.more > 0 ? (
        <Text variant="caption" tone="muted">
          {fill(t.askChat.more, { n: card.more })}
        </Text>
      ) : null}
    </View>
  );
}

/** A card link opened as the app routes it: a typed pathname with its params. */
function openLink(link: AskCardLink): void {
  router.push({ pathname: link.pathname, params: link.params } as never);
}

const BUCKET_ICONS: Record<'personal' | 'group' | 'rest', keyof typeof Ionicons.glyphMap> = {
  personal: 'person-outline',
  group: 'people-outline',
  rest: 'ellipsis-horizontal',
};

/**
 * A big list, summed up: the total, where it went with a Go into each place,
 * the latest few rows, and "See all" into the full results screen.
 */
function SummaryListBody({ card }: { card: Extract<AskCard, { kind: 'summaryList' }> }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const r = t.askResults;
  const money = useMoney();
  const [lead, ...others] = card.totals;
  const amountsText = (amounts: readonly { minor: string; currency: string }[]): string =>
    amounts.map((a) => money(a.minor, a.currency)).join(' + ');
  const range =
    card.first === card.last
      ? shortDate(card.first, locale)
      : fill(r.range, { from: shortDate(card.first, locale), to: shortDate(card.last, locale) });
  const bucketLabel = (b: (typeof card.buckets)[number]): string =>
    b.kind === 'personal'
      ? r.personal
      : b.kind === 'rest'
        ? fill(card.mode === 'source' ? r.otherGroups : r.otherCategories, { n: b.folded })
        : (b.label ?? r.personal);
  const heading = (label: string) => (
    <Text variant="micro" tone="muted" style={{ fontWeight: '700' }} accessibilityRole="header">
      {label}
    </Text>
  );
  return (
    <View style={{ gap: theme.spacing.md }}>
      <View style={{ gap: theme.spacing.xs }}>
        {lead ? (
          <Text variant="display" tabular numberOfLines={1} adjustsFontSizeToFit>
            {money(lead.minor, lead.currency)}
          </Text>
        ) : null}
        {others.length > 0 ? (
          <Text variant="caption" tone="muted" tabular>
            {`+ ${amountsText(others)}`}
          </Text>
        ) : null}
        <Text>{card.text}</Text>
        <Text variant="caption" tone="muted">
          {`${plural(locale, card.count, r.expenses)} · ${range}`}
        </Text>
      </View>

      <View style={{ gap: theme.spacing.sm }}>
        {heading(card.mode === 'source' ? r.byWhere : r.byCategory)}
        <ListCard>
          {card.buckets.map((b, i) => {
            const label = bucketLabel(b);
            const amount = amountsText(b.amounts);
            const count = plural(locale, b.count, r.expenses);
            return (
              <ListItem
                key={b.key}
                divider={i > 0}
                leading={
                  b.kind === 'category' ? (
                    <CategoryBadge
                      category={b.category}
                      size={28}
                      accent={RANK_COLORS[i] ?? REST_COLOR}
                    />
                  ) : (
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.surfaceMuted,
                      }}
                    >
                      <Ionicons
                        name={BUCKET_ICONS[b.kind]}
                        size={iconSize.sm}
                        color={theme.color.textMuted}
                      />
                    </View>
                  )
                }
                title={label}
                subtitle={count}
                amount={amount}
                chevron
                accessibilityRole="link"
                accessibilityLabel={`${label}, ${amount}, ${count}`}
                accessibilityHint={fill(r.open, { name: label })}
                onPress={() => openLink(b.link)}
              />
            );
          })}
        </ListCard>
      </View>

      {card.latest.length > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          {heading(r.latest)}
          <ListCard>
            {card.latest.map((row, i) => (
              <ListItem
                key={`${row.groupId ?? 'me'}:${row.id}`}
                divider={i > 0}
                title={row.title}
                subtitle={[row.sub, shortDate(row.date, locale)].filter(Boolean).join(' · ')}
                amount={money(row.minor, row.currency)}
                caption={row.share ? r.yourShare : undefined}
                chevron
                onPress={() =>
                  row.groupId
                    ? router.push(`/group/${row.groupId}/expense/${row.id}`)
                    : router.push({ pathname: '/personal/entry', params: { id: row.id } })
                }
              />
            ))}
          </ListCard>
        </View>
      ) : null}
    </View>
  );
}

function DatedBody({ card }: { card: Extract<AskCard, { kind: 'dated' }> }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.askChat;
  const money = useMoney();
  const when = (inDays: number): string =>
    inDays < 0
      ? s.overdue
      : inDays === 0
        ? s.dueToday
        : inDays === 1
          ? s.dueTomorrow
          : fill(s.dueIn, { n: inDays });
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text>{card.text}</Text>
      <ListCard>
        {card.rows.map((row, i) => (
          <ListItem
            key={row.key}
            divider={i > 0}
            title={row.title || shortDate(row.date, locale)}
            subtitle={`${when(row.inDays)} · ${shortDate(row.date, locale)}`}
            amount={row.minor !== null ? money(row.minor, row.currency) : undefined}
            captionTone={row.inDays < 0 ? 'negative' : undefined}
            chevron
            onPress={() =>
              row.href
                ? openAskRoute(row.href.pathname, row.href.params)
                : router.push('/personal/upcoming')
            }
          />
        ))}
      </ListCard>
    </View>
  );
}

function AiBody({ card, kids }: { card: Extract<AskCard, { kind: 'ai' }>; kids: boolean }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const money = useMoney();
  const tiles = factTiles(card.answer.facts);
  const pct = changePercent(card.answer.facts);
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text style={{ lineHeight: 22 }}>
        {answerParts(localizeIsoDates(card.answer.answer, locale), locale).map((part, i) => (
          <Text key={i} style={part.bold ? { fontWeight: '700' } : undefined}>
            {part.text}
          </Text>
        ))}
      </Text>
      {pct !== null && pct !== 0 ? (
        <Text
          variant="caption"
          style={{ color: pct < 0 ? theme.color.incomeText : theme.color.expenseText }}
        >
          {`${fill(pct < 0 ? t.spendingAsk.lower : t.spendingAsk.higher, { n: Math.abs(pct) })} ${t.spendingAsk.vsPrevious}`}
        </Text>
      ) : null}
      {tiles.length > 0 ? (
        <ListCard>
          {tiles.map((tile, i) => (
            <ListItem
              key={`${tile.kind}:${i}`}
              divider={i > 0}
              title={capitalizeFirst(
                localizeIsoDates(askTileLabel(t.spendingAsk, tile), locale),
                locale,
              )}
              amount={money(tile.amountMinor, tile.currency)}
            />
          ))}
        </ListCard>
      ) : null}
      {card.answer.subscriptions.length > 0 ? (
        <ListCard>
          {card.answer.subscriptions.map((sub, i) => (
            <ListItem
              key={`${sub.merchant}:${i}`}
              divider={i > 0}
              title={sub.merchant}
              subtitle={fill(t.spendingAsk.lastCharge, { date: shortDate(sub.lastDate, locale) })}
              amount={money(sub.amountMinor, sub.currency)}
            />
          ))}
        </ListCard>
      ) : null}
      <AnswerLinks links={card.answer.links} kids={kids} />
    </View>
  );
}

function UpsellBody({
  card,
  onChip,
  busy,
}: {
  card: Extract<AskCard, { kind: 'upsell' }>;
  onChip: (chip: AskChipSpec) => void;
  busy: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <Ionicons name="sparkles" size={iconSize.md} color={theme.color.brand} />
        <Text style={{ fontWeight: '700', flex: 1 }}>{card.text}</Text>
      </Row>
      <Text tone="muted">{card.body}</Text>
      {card.chips.length > 0 ? (
        <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {card.chips.map((chip) => (
            <Chip
              key={chip.id}
              label={chip.label}
              onCard
              onPress={busy ? undefined : () => onChip(chip)}
            />
          ))}
        </Row>
      ) : null}
      <Button
        label={t.askChat.seePro}
        variant="secondary"
        size="sm"
        onPress={() => router.push('/settings/upgrade')}
      />
    </View>
  );
}

/**
 * Hand a typed command to the voice screen, the way the hold-to-talk mic does:
 * an in-app push with a nonce this app issued, so the sentence is read on the
 * phone (never the agent) and lands on its review, where only a tap saves it.
 */
function openReview(heard: string): void {
  const hn = randomUUID();
  issueLinkNonce(hn);
  router.push({ pathname: '/voice', params: { heard, hn } });
}

function ActionBody({ card, busy }: { card: Extract<AskCard, { kind: 'action' }>; busy: boolean }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askChat;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text style={{ fontWeight: '700' }}>{card.text}</Text>
      <Text variant="caption" tone="muted">
        {s.actionNote}
      </Text>
      <Button
        label={s.actionReview}
        size="sm"
        accessibilityRole="button"
        accessibilityLabel={`${s.actionReview}: ${card.text}`}
        disabled={busy}
        onPress={() => openReview(card.heard)}
      />
    </View>
  );
}

/** A sentence card. Any ISO date in it (a model's fallback text) takes the phone's format. */
function PlainBody({ card }: { card: Extract<AskCard, { kind: 'text' | 'error' }> }) {
  const { locale } = useStrings();
  const text = localizeIsoDates(card.text, locale);
  return card.kind === 'error' ? (
    <Text tone={card.declined ? 'muted' : 'negative'}>{text}</Text>
  ) : (
    <Text>{text}</Text>
  );
}

function CardBody({
  card,
  onChip,
  busy,
  extra,
}: {
  card: AskCard;
  onChip: (chip: AskChipSpec) => void;
  busy: boolean;
  extra: Pick<
    AskAnswerCardProps,
    'onWatchAd' | 'onAddCredits' | 'onShareAgain' | 'kidsScreens' | 'inlineExpense'
  > & { closed?: boolean };
}) {
  switch (card.kind) {
    case 'total':
      return <TotalBody card={card} />;
    case 'donut':
      return <DonutBody card={card} />;
    case 'progress':
      return <ProgressBody card={card} />;
    case 'people':
      return <PeopleBody card={card} />;
    case 'rows':
      return <RowsBody card={card} />;
    case 'summaryList':
      return <SummaryListBody card={card} />;
    case 'dated':
      return <DatedBody card={card} />;
    case 'ai':
      return <AiBody card={card} kids={extra.kidsScreens ?? false} />;
    case 'upsell':
      return <UpsellBody card={card} onChip={onChip} busy={busy} />;
    case 'error':
    case 'text':
      return <PlainBody card={card} />;
    case 'action':
      return extra.inlineExpense && card.action === 'addExpense' ? (
        <AskExpenseCard heard={card.heard} closed={extra.closed} />
      ) : (
        <ActionBody card={card} busy={busy} />
      );
    case 'topup':
      return <TopupBody card={card} busy={busy} onWatchAd={extra.onWatchAd} />;
    case 'credits':
      return <CreditsBody card={card} busy={busy} onAddCredits={extra.onAddCredits} />;
    case 'export':
      return <ExportBody card={card} busy={busy} onShareAgain={extra.onShareAgain} />;
  }
}

function FeedbackButton({
  value,
  selected,
  onPress,
}: {
  value: 'up' | 'down';
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const icon =
    value === 'up'
      ? selected
        ? 'thumbs-up'
        : 'thumbs-up-outline'
      : selected
        ? 'thumbs-down'
        : 'thumbs-down-outline';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value === 'up' ? t.askChat.helpful : t.askChat.notHelpful}
      accessibilityState={{ selected }}
      hitSlop={12}
      onPress={onPress}
      style={{ padding: theme.spacing.xs }}
    >
      <Ionicons
        name={icon}
        size={iconSize.sm}
        color={selected ? theme.color.brand : theme.color.textMuted}
      />
    </Pressable>
  );
}

export function AskAnswerCard({
  message,
  arriving = false,
  onChip,
  onFeedback,
  busy,
  readOnly,
  openedAt,
  ...rest
}: AskAnswerCardProps) {
  const extra = {
    ...rest,
    closed: Boolean(readOnly) || (openedAt !== undefined && message.at < openedAt),
  };
  const theme = useTheme();
  const { t } = useStrings();
  const reduceMotion = useReducedMotion();
  // Kept from the first draw: a later answer must not cut this one's entrance short.
  const [entering] = useState(arriving && !reduceMotion);
  const card = message.card;
  const link = 'link' in card ? card.link : undefined;
  const fromModel = card.kind === 'ai';
  // "See all" shares the thumbs' row, so the card ends in one line, not two.
  const seeAll =
    card.kind === 'summaryList' ? (
      <Button
        label={fill(t.askResults.seeAll, { n: card.count })}
        variant="secondary"
        size="sm"
        onPress={() => openLink(card.seeAll)}
      />
    ) : null;
  return (
    <Arriving.Provider value={entering}>
      <View style={{ gap: theme.spacing.sm }}>
        <Arrive>
          <ChatCard label={fromModel ? { icon: 'sparkles', text: t.askChat.ai } : undefined}>
            <CardBody card={card} onChip={onChip} busy={busy} extra={extra} />
            {link ? <LinkButton link={link} /> : null}
            {!readOnly &&
            card.kind !== 'upsell' &&
            card.kind !== 'error' &&
            card.kind !== 'topup' &&
            card.kind !== 'credits' ? (
              <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                {seeAll}
                <View style={{ flex: 1 }} />
                <FeedbackButton
                  value="up"
                  selected={message.feedback === 'up'}
                  onPress={() => onFeedback('up')}
                />
                <FeedbackButton
                  value="down"
                  selected={message.feedback === 'down'}
                  onPress={() => onFeedback('down')}
                />
              </Row>
            ) : (
              seeAll
            )}
            {message.quick ? (
              <Text variant="micro" tone="muted">
                {t.askV2.quickAnswer}
              </Text>
            ) : null}
          </ChatCard>
        </Arrive>
        {message.followUps.length > 0 ? (
          <Arrive delay={450}>
            <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
              {message.followUps.map((chip) => (
                <Chip
                  key={chip.id}
                  label={chip.label}
                  onPress={busy ? undefined : () => onChip(chip)}
                />
              ))}
            </Row>
          </Arrive>
        ) : null}
      </View>
    </Arriving.Provider>
  );
}
