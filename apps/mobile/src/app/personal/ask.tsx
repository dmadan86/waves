/**
 * Ask about my spending (Me tab): one question, one answer, from your own ledger.
 *
 * The server builds a digest of the person's personal entries and the model only
 * phrases the answer; the figures under it (the facts, the subscriptions) are
 * computed there, not by the model, and are shown whatever the model said. A
 * single shot, not a chat: the question stays above its answer, a new question
 * clears the old answer so one can never look like the reply to the other, and a
 * failed ask keeps what was typed.
 *
 * Free people see the paywall card up front rather than after typing: the plan
 * gate is the server's, the screen only decides what to show.
 */

import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { router } from '@/lib/navigation';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';

import {
  Button,
  Callout,
  Card,
  directionalIcon,
  iconSize,
  Row,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AiConsentSheet, AiRobot } from '@/components/AiConsentSheet';
import { PlainHeader, SegmentedPills } from '@/components/standard';
import { useSpaceName } from '@/data/personalWealth';
import { PersonalGuard } from '@/components/PersonalGuard';
import { todayIso } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { answerParts, changePercent, factTiles, type Tile } from '@/lib/askDisplay';
import { wholeAmount } from '@/lib/homeToday';
import { ensureAiConsent } from '@/lib/aiConsent';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { callSpendingAsk, type AskAnswer } from '@/lib/spendingAsk/client';
import { useEntitlement } from '@/lib/useEntitlement';

const MAX = 500;
/** Shown once the question is this close to the limit. */
const COUNTER_FROM = 400;

type State =
  | { name: 'idle' }
  | { name: 'asking'; question: string }
  | { name: 'answered'; question: string; answer: AskAnswer }
  | { name: 'error'; message: string };

const TILE_ICON = {
  spent: 'wallet-outline',
  previous: 'calendar-outline',
  change: 'trending-down-outline',
  category: 'pricetag-outline',
  merchant: 'storefront-outline',
} as const;

type TileTint = { bg: string; ink: string; inkMuted: string };

function IconTile({ name, tint }: { name: string; tint: TileTint }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: 40,
        height: 40,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint.bg,
      }}
    >
      <Ionicons name={name as 'home'} size={iconSize.md} color={tint.ink} />
    </View>
  );
}

function NumberTile({ tile, label, value }: { tile: Tile; label: string; value: string }) {
  const theme = useTheme();
  const tint =
    tile.kind === 'spent'
      ? theme.tint.sky
      : tile.kind === 'previous'
        ? theme.tint.lilac
        : tile.kind === 'change'
          ? theme.tint.mint
          : tile.kind === 'category'
            ? theme.tint.peach
            : theme.tint.sky;
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flexGrow: 1,
        flexBasis: tile.kind === 'merchant' ? '100%' : '46%',
        flexDirection: 'row',
        gap: theme.spacing.sm,
        alignItems: 'center',
        backgroundColor: tint.bg,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.md,
      }}
    >
      <Ionicons name={TILE_ICON[tile.kind]} size={iconSize.md} color={tint.ink} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="caption" style={{ color: tint.inkMuted }}>
          {label}
        </Text>
        <Text style={{ fontWeight: '700', color: tint.ink, fontVariant: ['tabular-nums'] }}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function AskScreenBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const s = t.spendingAsk;
  const { isPaid } = useEntitlement();
  const viewerId = useViewerId();
  // Opened from a household (`?space=`): the same question over the group's shared spend.
  const { space } = useLocalSearchParams<{ space?: string }>();
  const spaceName = useSpaceName(space);
  const [consentOpen, setConsentOpen] = useState(false);
  const consentAnswer = useRef<((yes: boolean) => void) | null>(null);
  // The consent question is a bottom sheet, handed to ensureAiConsent as its `confirm`.
  const confirm = (): Promise<boolean> =>
    new Promise((resolve) => {
      consentAnswer.current = resolve;
      setConsentOpen(true);
    });
  const answerConsent = (yes: boolean): void => {
    setConsentOpen(false);
    consentAnswer.current?.(yes);
    consentAnswer.current = null;
  };
  const dc = useDefaultCurrency();
  const [text, setText] = useState('');
  const [state, setState] = useState<State>({ name: 'idle' });

  const todayNow = todayIso();
  // The first week of a month has little spend yet, so start on the month that just ended.
  const [period, setPeriod] = useState<'this' | 'last'>(
    Number(todayNow.slice(8, 10)) <= 7 ? 'last' : 'this',
  );
  const monthStart = `${todayNow.slice(0, 7)}-01`;
  const prevEnd = new Date(Date.parse(`${monthStart}T00:00:00Z`) - 864e5)
    .toISOString()
    .slice(0, 10);
  const from = period === 'last' ? `${prevEnd.slice(0, 7)}-01` : monthStart;
  const today = period === 'last' ? prevEnd : todayNow;
  const dayLabel = (iso: string): string =>
    dateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));
  const fmt = (minor: string, currency: string): string => {
    const neg = minor.startsWith('-');
    const out = wholeAmount(BigInt(neg ? minor.slice(1) : minor), currency, locale);
    return neg ? `−${out}` : out;
  };

  const ask = async (): Promise<void> => {
    const question = text.trim();
    if (!question || state.name === 'asking') return;
    if (!isPaid) {
      router.push('/paywall');
      return;
    }
    // No consent, no call: nothing leaves the phone until the person allows it.
    if (!(await ensureAiConsent(viewerId, confirm, t))) {
      setState({ name: 'error', message: t.spacePrivacy.aiDeclined });
      return;
    }
    setState({ name: 'asking', question });
    const result = await callSpendingAsk({
      question,
      from,
      to: today,
      ...(space ? { space } : { currency: dc }),
    });
    if (result.kind === 'ok') {
      setState({ name: 'answered', question, answer: result.answer });
    } else if (result.kind === 'paid') {
      router.push('/paywall');
      setState({ name: 'idle' });
    } else {
      setState({
        name: 'error',
        message:
          result.kind === 'quota'
            ? fill(s.quota, { limit: result.limit })
            : result.kind === 'rate'
              ? s.rate
              : result.kind === 'unavailable'
                ? s.unavailable
                : s.failed,
      });
    }
  };

  const busy = state.name === 'asking';
  const answered = state.name === 'answered' ? state.answer : null;
  const pct = answered ? changePercent(answered.facts) : null;
  const tiles = answered ? factTiles(answered.facts) : [];
  const tileLabel = (tile: Tile): string =>
    tile.kind === 'spent'
      ? s.tileSpent
      : tile.kind === 'previous'
        ? s.tilePrevious
        : tile.kind === 'change'
          ? s.tileChange
          : tile.kind === 'category'
            ? fill(s.tileCategory, { name: tile.name ?? '' })
            : s.tileMerchant;
  const cadenceLabel = { monthly: s.monthly, weekly: s.weekly, yearly: s.yearly } as const;

  return (
    <Screen edges={[]}>
      <PlainHeader title={s.title} subtitle={spaceName} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            {
              marginTop: theme.spacing.sm,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              backgroundColor: theme.color.brandSoft,
              borderRadius: theme.radius.lg,
              padding: theme.spacing.md,
            },
          ]}
        >
          <View style={{ flex: 1, gap: theme.spacing.xs }}>
            <Text>{s.sub}</Text>
            <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
              <Ionicons name="calendar-outline" size={iconSize.sm} color={theme.color.textMuted} />
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {fill(period === 'last' ? s.periodLast : s.period, {
                  from: dayLabel(from),
                  to: dayLabel(today),
                })}
              </Text>
            </Row>
          </View>
          <AiRobot />
        </View>

        <SegmentedPills
          options={[
            { value: 'this', label: s.thisMonth },
            { value: 'last', label: s.lastMonth },
          ]}
          value={period}
          onChange={setPeriod}
        />

        {!isPaid ? (
          <Card style={{ gap: theme.spacing.sm }}>
            <Text style={{ fontWeight: '700' }}>{s.paywallTitle}</Text>
            <Text tone="muted">{s.paywallBody}</Text>
            <Button label={s.unlock} onPress={() => router.push('/paywall')} />
          </Card>
        ) : null}

        {/* Stacked, not a row of chips: the questions are long and wrap at phone width.
            A tap fills the box; the person still presses Ask. */}
        <View style={{ gap: theme.spacing.sm }}>
          {(
            [
              [s.q1, 'bar-chart', theme.tint.sky],
              [s.q2, 'card', theme.tint.lilac],
              [s.q3, 'restaurant', theme.tint.mint],
            ] as const
          ).map(([q, icon, tint]) => (
            <Pressable
              key={q}
              accessibilityRole="button"
              accessibilityLabel={q}
              disabled={busy}
              onPress={() => (isPaid ? setText(q) : router.push('/paywall'))}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.md,
                padding: theme.spacing.sm,
                paddingEnd: theme.spacing.md,
                borderRadius: theme.radius.lg,
                borderWidth: 1,
                borderColor: theme.color.border,
                backgroundColor: theme.color.surface,
                minHeight: 56,
              }}
            >
              <IconTile name={icon} tint={tint} />
              <Text style={{ flex: 1 }}>{q}</Text>
              <Ionicons
                name={directionalIcon('chevron-forward')}
                size={iconSize.sm}
                color={theme.color.textFaint}
              />
            </Pressable>
          ))}
        </View>

        <View
          style={[
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              borderWidth: 1.5,
              borderColor: theme.color.brand,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.color.surface,
              padding: theme.spacing.sm,
              paddingStart: theme.spacing.md,
            },
          ]}
        >
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.slice(0, MAX))}
            maxLength={MAX}
            multiline
            editable={!busy}
            accessibilityLabel={s.placeholder}
            placeholder={s.placeholder}
            placeholderTextColor={theme.color.textFaint}
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 16,
              color: theme.color.text,
              textAlignVertical: 'center',
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.send}
            accessibilityState={{ disabled: busy || text.trim() === '' }}
            disabled={busy || text.trim() === ''}
            onPress={() => void ask()}
            style={{
              width: 48,
              height: 48,
              borderRadius: theme.radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brand,
              opacity: busy || text.trim() === '' ? 0.45 : 1,
            }}
          >
            <Ionicons name={'send'} size={iconSize.md} color={theme.color.onBrand} />
          </Pressable>
        </View>
        {text.length >= COUNTER_FROM ? (
          <Text variant="micro" tone="muted">
            {fill(s.counter, { n: text.length, max: MAX })}
          </Text>
        ) : null}

        {busy ? (
          <Row
            style={{ alignItems: 'center', gap: theme.spacing.sm }}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator color={theme.color.brand} />
            <Text tone="muted">{s.asking}</Text>
          </Row>
        ) : null}

        {state.name === 'error' ? <Callout tone="negative">{state.message}</Callout> : null}

        {state.name === 'answered' ? (
          <View style={{ gap: theme.spacing.md }} accessibilityLiveRegion="polite">
            <Card style={{ gap: theme.spacing.md }}>
              <Row
                style={{
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.spacing.sm,
                }}
              >
                <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                  <Ionicons name="sparkles" size={iconSize.md} color={theme.color.brand} />
                  <Text style={{ fontWeight: '700', color: theme.color.brand }}>{s.aiAnswer}</Text>
                </Row>
                <Row
                  style={{
                    alignItems: 'center',
                    gap: theme.spacing.xs,
                    backgroundColor: theme.color.brandSoft,
                    borderRadius: theme.radius.pill,
                    paddingVertical: theme.spacing.xs,
                    paddingHorizontal: theme.spacing.sm,
                    flexShrink: 1,
                  }}
                >
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={iconSize.sm}
                    color={theme.color.textMuted}
                  />
                  <Text variant="micro" tone="muted" style={{ flexShrink: 1 }}>
                    {s.basedOnData}
                  </Text>
                </Row>
              </Row>
              <Text variant="title" accessibilityRole="header">
                {state.question}
              </Text>
              <Text style={{ lineHeight: 24 }}>
                {answerParts(state.answer.answer, locale).map((part, i) => (
                  <Text key={i} style={part.bold ? { fontWeight: '700' } : undefined}>
                    {part.text}
                  </Text>
                ))}
              </Text>
              {pct !== null && pct !== 0 ? (
                <Row
                  style={{
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    backgroundColor: pct < 0 ? theme.color.positiveSoft : theme.color.negativeSoft,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.sm,
                  }}
                >
                  <Ionicons
                    name={pct < 0 ? 'arrow-down' : 'arrow-up'}
                    size={iconSize.md}
                    color={pct < 0 ? theme.color.incomeText : theme.color.expenseText}
                  />
                  <Text style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontWeight: '700',
                        color: pct < 0 ? theme.color.incomeText : theme.color.expenseText,
                      }}
                    >
                      {fill(pct < 0 ? s.lower : s.higher, { n: Math.abs(pct) })}
                    </Text>{' '}
                    <Text variant="caption" tone="muted">
                      {s.vsPrevious}
                    </Text>
                  </Text>
                </Row>
              ) : null}
              {tiles.length > 0 ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <View style={{ height: 1, backgroundColor: theme.color.border }} />
                  <Text variant="title" accessibilityRole="header">
                    {s.facts}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                    {tiles.map((tile, i) => (
                      <NumberTile
                        key={i}
                        tile={tile}
                        label={tileLabel(tile)}
                        value={fmt(tile.amountMinor, tile.currency)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
              <Text variant="micro" tone="muted">
                {s.ledgerNote}
              </Text>
            </Card>

            {state.answer.subscriptions.length > 0 ? (
              <Card style={{ gap: theme.spacing.sm }}>
                <Text style={{ fontWeight: '700' }}>{s.subscriptions}</Text>
                <Text variant="caption" tone="muted">
                  {s.subscriptionsHint}
                </Text>
                {state.answer.subscriptions.map((sub, i) => (
                  <Row
                    key={i}
                    style={{
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: theme.spacing.md,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontWeight: '600', textTransform: 'capitalize' }}
                      >
                        {sub.merchant}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {cadenceLabel[sub.cadence]} ·{' '}
                        {fill(s.lastCharge, { date: dayLabel(sub.lastDate) })}
                      </Text>
                    </View>
                    <Text style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                      {fmt(sub.amountMinor, sub.currency)}
                    </Text>
                  </Row>
                ))}
              </Card>
            ) : null}

            <Button
              label={s.askAnother}
              variant="secondary"
              fullWidth
              icon={<Ionicons name="refresh" size={iconSize.md} color={theme.color.brand} />}
              onPress={() => {
                setText('');
                setState({ name: 'idle' });
              }}
            />
          </View>
        ) : null}
      </ScrollView>
      <AiConsentSheet
        visible={consentOpen}
        onAllow={() => answerConsent(true)}
        onNotNow={() => answerConsent(false)}
      />
    </Screen>
  );
}

export default function AskScreen() {
  return (
    <PersonalGuard>
      <AskScreenBody />
    </PersonalGuard>
  );
}
