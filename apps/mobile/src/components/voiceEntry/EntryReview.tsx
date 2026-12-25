/**
 * The review: what was said, one card per entry, a choice where the parser was unsure, and an
 * editor that opens in place. Swipe a card to remove it. Nothing here writes; the screen does.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Reanimated, { FadeInDown, FadeOutLeft, LinearTransition } from 'react-native-reanimated';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Button, iconSize, Text, useTheme } from '@waves/ui';

import { CategoryRow, CategorySheet } from '@/components/Category';
import { DetailRow } from '@/components/DetailRows';
import { DatePickerBlock } from '@/components/personal/DatePickerBlock';
import { StandardCard } from '@/components/standard';
import { useStrings } from '@/i18n';
import { useReducedMotion } from '@/lib/reducedMotion';
import { resolveCategory } from '@waves/core';
import { EntryBadge } from './EntryParts';
import { MantaSpot } from './MantaFlight';
import {
  blocks,
  heardAmounts,
  isReady,
  type EntryDraft,
  type SavedBatch,
} from '@/lib/voiceEntry/entries';

export interface EntryFmt {
  money: (major: string, currency: string) => string;
  minor: (minor: bigint, currency: string) => string;
  symbol: (currency: string) => string;
  category: (key: string | null) => string;
  day: (iso: string) => string;
}

/** "What you said": the manta, the words and a pencil that opens them for correcting. */
export function EntryHeard({ text, onSubmit }: { text: string; onSubmit: (text: string) => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
      <View style={{ width: 70, alignItems: 'center' }}>
        <MantaSpot spot="heard" width={70} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="micro" tone="muted">
          {s.whatYouSaid}
        </Text>
        {editing ? (
          <TextInput
            testID="entry-heard-input"
            autoFocus
            value={draft}
            onChangeText={setDraft}
            returnKeyType="done"
            onSubmitEditing={() => {
              setEditing(false);
              if (draft.trim()) onSubmit(draft.trim());
            }}
            style={{ fontSize: 15, fontWeight: '600', color: theme.color.text, padding: 0 }}
          />
        ) : (
          <Text style={{ fontWeight: '600' }}>{text}</Text>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.editHeard}
        hitSlop={10}
        onPress={() => {
          setDraft(text);
          setEditing(true);
        }}
      >
        <Ionicons name="create-outline" size={iconSize.md} color={theme.color.textMuted} />
      </Pressable>
    </View>
  );
}

/** Saved: a quiet one-line card with an Undo that really removes what was written. */
export function EntrySavedCard({
  batch,
  fmt,
  busy,
  onUndo,
}: {
  batch: SavedBatch;
  fmt: EntryFmt;
  busy: boolean;
  onUndo: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const { summary } = batch;
  const amount =
    summary.currency && summary.label !== 'mixed' ? fmt.minor(summary.minor, summary.currency) : '';
  // After a partial undo only what is still saved is listed.
  const kept = new Set(batch.writes.map((write) => write.id));
  const rows = batch.items.filter((item) => kept.has(item.key));
  return (
    <StandardCard>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
        <Ionicons name="checkmark-circle" size={iconSize.lg} color={theme.color.positive} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700' }}>
            {summary.count === 1 ? s.savedOne : s.savedMany.replace('{n}', String(summary.count))}
          </Text>
          <Text variant="caption" tone="muted">
            {[amount, fmt.day(batch.date)].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Button
          testID="entry-undo"
          label={s.undo}
          variant="secondary"
          size="sm"
          disabled={busy}
          onPress={onUndo}
        />
      </View>
      {rows.length > 1
        ? rows.map((item) => (
            <View
              key={item.key}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingLeft: iconSize.lg + theme.spacing.md,
                marginTop: theme.spacing.xs,
              }}
            >
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                {item.note || fmt.category(item.category)}
              </Text>
              <Text variant="caption" style={{ fontWeight: '600' }}>
                {fmt.money(item.amount, item.currency)}
              </Text>
            </View>
          ))
        : null}
    </StandardCard>
  );
}

function CategoryChip({
  draft,
  fmt,
  onPress,
}: {
  draft: EntryDraft;
  fmt: EntryFmt;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const resolved = resolveCategory(draft.category, null);
  const tint = theme.tint[resolved.tint];
  if (draft.kind === 'income' && !draft.category) {
    return (
      <View
        style={{
          paddingHorizontal: theme.spacing.md,
          paddingVertical: 4,
          borderRadius: theme.radius.sm,
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Text variant="caption" style={{ fontWeight: '600' }}>
          {s.income}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fmt.category(draft.category)}
        onPress={onPress}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: 4,
          borderRadius: theme.radius.sm,
          borderWidth: draft.guessed ? 1 : 0,
          borderStyle: 'dashed',
          borderColor: theme.color.textMuted,
          backgroundColor: draft.guessed ? 'transparent' : tint.bg,
        }}
      >
        <Ionicons
          name={resolved.icon as keyof typeof Ionicons.glyphMap}
          size={iconSize.sm}
          color={draft.guessed ? theme.color.textMuted : tint.ink}
        />
        <Text
          variant="caption"
          style={{ fontWeight: '700', color: draft.guessed ? theme.color.text : tint.ink }}
        >
          {fmt.category(draft.category) + (draft.guessed ? ' ?' : '')}
        </Text>
        {draft.guessed ? (
          <Ionicons name="chevron-down" size={iconSize.sm} color={theme.color.textMuted} />
        ) : null}
      </Pressable>
      {draft.guessed ? (
        <Text variant="micro" tone="muted">
          {s.tapToChange}
        </Text>
      ) : null}
    </View>
  );
}

function EntryCard({
  draft,
  fmt,
  index,
  onOpen,
  onCategory,
  onAnswer,
  onRemove,
}: {
  draft: EntryDraft;
  fmt: EntryFmt;
  index: number;
  onOpen: () => void;
  onCategory: () => void;
  onAnswer: (answerKey: string) => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const ready = isReady(draft);
  const question = draft.questions[0];
  return (
    <Swipeable
      overshootRight={false}
      rightThreshold={72}
      onSwipeableOpen={onRemove}
      renderRightActions={() => (
        <View
          style={{
            width: 72,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.lg,
            backgroundColor: theme.color.negative,
          }}
        >
          <Ionicons name="trash-outline" size={iconSize.md} color={theme.color.onBrand} />
        </View>
      )}
    >
      <Pressable
        testID={`entry-card-${index}`}
        accessibilityRole="button"
        accessibilityLabel={`${draft.note} ${fmt.money(draft.amount, draft.currency)}`}
        onPress={onOpen}
      >
        <StandardCard>
          <View style={{ gap: theme.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <EntryBadge
                category={draft.category}
                note={draft.note}
                income={draft.kind === 'income'}
                size={44}
                status={ready ? 'ready' : 'check'}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700' }} numberOfLines={1}>
                  {draft.note || fmt.category(draft.category)}
                </Text>
                <Text variant="micro" tone="muted">
                  {fmt.day(draft.date)}
                </Text>
              </View>
              <Text
                style={{
                  fontWeight: '800',
                  fontSize: 18,
                  color: draft.kind === 'income' ? theme.color.positive : theme.color.text,
                }}
              >
                {(draft.kind === 'income' ? '+' : '') +
                  fmt.money(draft.amount, draft.currency) +
                  (question && blocks(question) ? '?' : '')}
              </Text>
            </View>
            <View style={{ paddingStart: 44 + theme.spacing.md }}>
              <CategoryChip draft={draft} fmt={fmt} onPress={onCategory} />
            </View>
            {question ? (
              <View
                style={{
                  gap: theme.spacing.sm,
                  paddingTop: theme.spacing.sm,
                  borderTopWidth: 1,
                  borderTopColor: theme.color.border,
                }}
              >
                <Text variant="caption">{question.prompt}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                  {question.answers.map((answer) => (
                    <View key={answer.key} style={{ flexGrow: 1, flexBasis: 120 }}>
                      <Button
                        testID={`entry-answer-${answer.key}`}
                        label={answer.label}
                        // The reading already filled in is marked; tapping the other switches it.
                        variant={
                          !blocks(question) && answer.amount === draft.amount && !answer.split
                            ? 'brand'
                            : 'secondary'
                        }
                        fullWidth
                        onPress={() => onAnswer(answer.key)}
                      />
                    </View>
                  ))}
                </View>
                <Button
                  testID={`entry-discard-${index}`}
                  label={s.discard}
                  variant="ghost"
                  size="sm"
                  onPress={onRemove}
                  style={{ alignSelf: 'flex-start' }}
                />
              </View>
            ) : null}
          </View>
        </StandardCard>
      </Pressable>
    </Swipeable>
  );
}

function EntryEditor({
  draft,
  fmt,
  onAmount,
  onChange,
  onDone,
}: {
  draft: EntryDraft;
  fmt: EntryFmt;
  onAmount: (text: string) => void;
  onChange: (patch: Partial<EntryDraft>) => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const [picking, setPicking] = useState<'category' | 'date' | null>(null);
  const heard = heardAmounts(draft);
  const name = draft.note || fmt.category(draft.category);
  return (
    <StandardCard>
      <View style={{ gap: theme.spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="subheading" style={{ flex: 1 }} numberOfLines={1}>
            {s.editEntry.replace('{name}', name)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.done}
            hitSlop={10}
            onPress={onDone}
          >
            <Ionicons name="close" size={iconSize.md} color={theme.color.textMuted} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <Text style={{ fontSize: 28, fontWeight: '700', color: theme.color.textMuted }}>
            {fmt.symbol(draft.currency)}
          </Text>
          <TextInput
            testID="entry-amount-input"
            value={draft.amount}
            onChangeText={onAmount}
            keyboardType="decimal-pad"
            accessibilityLabel={s.editEntry.replace('{name}', name)}
            style={{
              flex: 1,
              fontSize: 28,
              fontWeight: '700',
              color: theme.color.text,
              padding: 0,
            }}
          />
        </View>
        <TextInput
          testID="entry-note-input"
          value={draft.note}
          onChangeText={(note) => onChange({ note })}
          placeholder={s.whatFor}
          placeholderTextColor={theme.color.textFaint}
          style={{ fontSize: 16, color: theme.color.text, padding: 0 }}
        />
        <View>
          <CategoryRow
            dense
            label={s.category}
            value={draft.category}
            onPress={() => setPicking('category')}
          />
          <View style={{ height: 1, backgroundColor: theme.color.border }} />
          <DetailRow
            dense
            icon="calendar-outline"
            label={s.date}
            value={fmt.day(draft.date)}
            onPress={() => setPicking(picking === 'date' ? null : 'date')}
          />
        </View>
        <DatePickerBlock
          open={picking === 'date'}
          value={draft.date}
          onChange={(date) => onChange({ date })}
          onClose={() => setPicking(null)}
        />
        {heard ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
            <Ionicons name="alert-circle-outline" size={iconSize.sm} color={theme.color.negative} />
            <Text variant="caption" style={{ color: theme.color.negative, flex: 1 }}>
              {s.typeTheOne
                .replace('{a}', fmt.money(heard[0], draft.currency))
                .replace('{b}', fmt.money(heard[1], draft.currency))}
            </Text>
          </View>
        ) : null}
        <Button
          testID="entry-editor-done"
          label={s.done}
          variant="brand"
          fullWidth
          onPress={onDone}
        />
      </View>
      {picking === 'category' ? (
        <CategorySheet
          value={draft.category}
          onChange={(category) => {
            onChange({ category, guessed: false });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </StandardCard>
  );
}

export function EntryList({
  drafts,
  fmt,
  editingKey,
  onEdit,
  onAnswer,
  onAmount,
  onChange,
  onRemove,
}: {
  drafts: readonly EntryDraft[];
  fmt: EntryFmt;
  editingKey: string | null;
  onEdit: (key: string | null) => void;
  onAnswer: (key: string, answerKey: string) => void;
  onAmount: (key: string, text: string) => void;
  onChange: (key: string, patch: Partial<EntryDraft>) => void;
  onRemove: (key: string) => void;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const cardLayout = reduce ? undefined : LinearTransition.springify().damping(18);
  const [categoryFor, setCategoryFor] = useState<string | null>(null);
  const picking = drafts.find((draft) => draft.key === categoryFor);
  return (
    <Reanimated.View style={{ gap: theme.spacing.sm }} layout={cardLayout}>
      {drafts.map((draft, index) => (
        <Reanimated.View
          key={draft.key}
          entering={
            reduce
              ? undefined
              : FadeInDown.delay(index * 60)
                  .springify()
                  .damping(18)
          }
          exiting={reduce ? undefined : FadeOutLeft.duration(200)}
          layout={cardLayout}
        >
          {draft.key === editingKey ? (
            <EntryEditor
              draft={draft}
              fmt={fmt}
              onAmount={(text) => onAmount(draft.key, text)}
              onChange={(patch) => onChange(draft.key, patch)}
              onDone={() => onEdit(null)}
            />
          ) : (
            <EntryCard
              draft={draft}
              fmt={fmt}
              index={index}
              onOpen={() => onEdit(draft.key)}
              onCategory={() => setCategoryFor(draft.key)}
              onAnswer={(answerKey) => onAnswer(draft.key, answerKey)}
              onRemove={() => onRemove(draft.key)}
            />
          )}
        </Reanimated.View>
      ))}
      {picking ? (
        <CategorySheet
          value={picking.category}
          onChange={(category) => {
            onChange(picking.key, { category, guessed: false });
            setCategoryFor(null);
          }}
          onClose={() => setCategoryFor(null)}
        />
      ) : null}
    </Reanimated.View>
  );
}
