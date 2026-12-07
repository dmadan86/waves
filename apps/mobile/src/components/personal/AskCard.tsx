/**
 * "Ask about your spending" on Home, under the summary card: a one-line composer, a few question
 * chips picked on the device, and the answer folded open inside the card. The same flow as the
 * Ask screen (`useSpendingAsk`); "Ask a follow-up" carries the question over to that screen.
 * Free people see the chips and are taken to the upgrade screen on any ask. No ads here.
 */

import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { AiConsentSheet } from '@/components/AiConsentSheet';
import { StandardCard } from '@/components/standard';
import { fill, useStrings } from '@/i18n';
import { answerParts, factTiles } from '@/lib/askDisplay';
import type { AskChip } from '@/lib/askChips';
import { wholeAmount } from '@/lib/homeToday';
import { router } from '@/lib/navigation';
import { askTileLabel, defaultAskRange, useSpendingAsk } from '@/lib/spendingAsk/useSpendingAsk';

const MAX = 500;

export function AskCard({
  today,
  space,
  chips,
  categoryLabel,
  tinted = false,
}: {
  today: string;
  /** A group's id when drawn on a shared space's Home. */
  space?: string;
  chips: readonly AskChip[];
  categoryLabel: (category: string) => string;
  /** A shared space's Home: a brand-tinted card, a round chat mark and a white composer. */
  tinted?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const c = t.askCard;
  const { state, ask, reset, isPaid, consent } = useSpendingAsk(space);
  const [text, setText] = useState('');
  const range = defaultAskRange(today);
  const busy = state.name === 'asking';
  const open = state.name !== 'idle';
  const send = (q: string): void => {
    setText(q);
    void ask(q, range);
  };
  const chipText = (chip: AskChip): string =>
    chip.kind === 'up'
      ? fill(c.chipUp, { category: categoryLabel(chip.category), pct: chip.pct })
      : chip.kind === 'where'
        ? c.chipWhere
        : c.chipSubs;
  const fmt = (minor: string, currency: string): string => {
    const neg = minor.startsWith('-');
    const out = wholeAmount(BigInt(neg ? minor.slice(1) : minor), currency, locale);
    return neg ? `−${out}` : out;
  };
  const hasText = text.trim() !== '';
  const tiles = state.name === 'answered' ? factTiles(state.answer.facts).slice(0, 3) : [];

  return (
    <StandardCard
      style={{
        gap: theme.spacing.sm,
        borderColor: tinted ? theme.color.brandSoft : `${theme.color.brand}40`,
        ...(tinted ? { backgroundColor: theme.color.brandSoft } : null),
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        <View
          style={{
            width: tinted ? 34 : 30,
            height: tinted ? 34 : 30,
            borderRadius: tinted ? theme.radius.pill : theme.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tinted ? theme.color.surface : theme.color.brandSoft,
          }}
        >
          <Ionicons
            name={tinted ? 'chatbubble-ellipses-outline' : 'sparkles'}
            size={iconSize.sm}
            color={theme.color.brand}
          />
        </View>
        <Text accessibilityRole="header" style={{ flex: 1, fontSize: 15, fontWeight: '700' }}>
          {c.title}
        </Text>
        {!isPaid ? (
          <View
            style={{
              borderRadius: theme.radius.pill,
              paddingHorizontal: theme.spacing.sm,
              paddingVertical: 2,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Text variant="micro" style={{ fontWeight: '700', color: theme.color.brand }}>
              {c.pro}
            </Text>
          </View>
        ) : null}
      </Row>

      <Row
        style={{
          alignItems: 'center',
          gap: theme.spacing.sm,
          minHeight: tinted ? 44 : 40,
          paddingStart: theme.spacing.md,
          paddingEnd: 5,
          borderRadius: theme.radius.pill,
          backgroundColor: tinted ? theme.color.surface : theme.color.surfaceMuted,
        }}
      >
        <TextInput
          value={text}
          onChangeText={(v) => setText(v.slice(0, MAX))}
          editable={!busy}
          returnKeyType="send"
          onSubmitEditing={() => hasText && send(text)}
          accessibilityLabel={c.placeholder}
          placeholder={c.placeholder}
          placeholderTextColor={theme.color.textFaint}
          style={{ flex: 1, fontSize: 14, paddingVertical: 0, color: theme.color.text }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasText ? t.spendingAsk.send : c.speak}
          disabled={busy}
          hitSlop={8}
          onPress={() =>
            hasText
              ? send(text)
              : router.push({
                  pathname: '/voice',
                  params: space ? { group: space } : { scope: 'personal' },
                })
          }
          style={{
            width: tinted ? 34 : 30,
            height: tinted ? 34 : 30,
            borderRadius: theme.radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brand,
            opacity: busy ? 0.45 : 1,
          }}
        >
          <Ionicons
            name={hasText ? 'arrow-up' : 'mic'}
            size={iconSize.sm}
            color={theme.color.onBrand}
          />
        </Pressable>
      </Row>

      {!open && chips.length > 0 ? (
        <Row style={{ flexWrap: 'wrap', gap: theme.spacing.xs }}>
          {chips.map((chip, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              onPress={() => send(chipText(chip))}
              style={{
                borderRadius: theme.radius.pill,
                borderWidth: 1,
                borderColor: theme.color.border,
                ...(tinted ? { backgroundColor: theme.color.surface } : null),
                paddingHorizontal: theme.spacing.sm,
                paddingVertical: 5,
                maxWidth: '100%',
              }}
            >
              <Text variant="caption" numberOfLines={1}>
                {chipText(chip)}
              </Text>
            </Pressable>
          ))}
        </Row>
      ) : null}

      {!isPaid && !open ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/settings/upgrade')}>
          <Text variant="micro" tone="muted">
            {`${c.freeLine} · `}
            <Text variant="micro" style={{ fontWeight: '700', color: theme.color.brand }}>
              {`${c.tryPro} ›`}
            </Text>
          </Text>
        </Pressable>
      ) : null}

      {open ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            gap: theme.spacing.sm,
            paddingTop: theme.spacing.sm,
            borderTopWidth: 1,
            borderTopColor: theme.color.border,
          }}
        >
          {busy ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <ActivityIndicator size="small" color={theme.color.brand} />
              <Text variant="caption" tone="muted">
                {t.spendingAsk.asking}
              </Text>
            </Row>
          ) : null}

          {state.name === 'error' ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {state.message}
              </Text>
              {!state.declined && hasText ? (
                <Pressable accessibilityRole="button" onPress={() => send(text)} hitSlop={8}>
                  <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
                    {c.retry}
                  </Text>
                </Pressable>
              ) : null}
            </Row>
          ) : null}

          {state.name === 'answered' ? (
            <>
              <Text style={{ fontSize: 14, lineHeight: 20 }}>
                {answerParts(state.answer.answer, locale).map((part, i) => (
                  <Text
                    key={i}
                    style={[
                      { fontSize: 14, lineHeight: 20 },
                      part.bold ? { fontWeight: '700' } : null,
                    ]}
                  >
                    {part.text}
                  </Text>
                ))}
              </Text>
              {tiles.length > 0 ? (
                <Row style={{ gap: theme.spacing.xs }}>
                  {tiles.map((tile, i) => (
                    <View
                      key={i}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: theme.spacing.sm,
                        borderRadius: theme.radius.md,
                        backgroundColor: tinted ? theme.color.surface : theme.color.surfaceMuted,
                      }}
                    >
                      <Text variant="micro" tone="muted" numberOfLines={1}>
                        {/* Short labels: three tiles share one row, the full wording lives on the Ask screen. */}
                        {tile.kind === 'spent'
                          ? t.askCard.shortSpent
                          : tile.kind === 'previous'
                            ? t.askCard.shortPrevious
                            : tile.kind === 'category' || tile.kind === 'merchant'
                              ? tile.name
                              : askTileLabel(t.spendingAsk, tile)}
                      </Text>
                      <Text
                        tabular
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={{ fontSize: 13, fontWeight: '700' }}
                      >
                        {fmt(tile.amountMinor, tile.currency)}
                      </Text>
                    </View>
                  ))}
                </Row>
              ) : null}
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() =>
                    router.push({
                      pathname: '/personal/ask',
                      params: { q: state.question, ...(space ? { space } : {}) },
                    })
                  }
                >
                  <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
                    {`${c.followUp} ›`}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    reset();
                    setText('');
                  }}
                >
                  <Text variant="caption" tone="muted">{`${c.close} ✕`}</Text>
                </Pressable>
              </Row>
            </>
          ) : null}
          {state.name === 'error' ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              style={{ alignSelf: 'flex-end' }}
              onPress={() => {
                reset();
                setText('');
              }}
            >
              <Text variant="caption" tone="muted">{`${c.close} ✕`}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <AiConsentSheet
        visible={consent.visible}
        onAllow={consent.onAllow}
        onNotNow={consent.onNotNow}
      />
    </StandardCard>
  );
}
