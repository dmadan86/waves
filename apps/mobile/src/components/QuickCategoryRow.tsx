/**
 * "Category (optional)" — the quick sheet's one nod to TDR §8's charts.
 *
 * The catalog's first few entries as circular glyphs so the common ones are
 * one tap rather than a sheet away, and "More" for the full list
 * (`CategoryChoices`,
 * the same catalog the capture screen's chip row and the expense form's own
 * category field draw from — nothing here is a second category system).
 *
 * Optional, unlike the capture screen's guess-and-confirm chips: nothing is
 * pre-selected and nothing is guessed from the note, because a quick add's
 * note is typed after the amount, if at all, and a category guessed off an
 * empty field would just be wrong. Tapping the one already chosen clears it —
 * the one way back to "optional" without a separate control for it.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { resolveCategory, type CategoryMeta, type ResolvedCategory } from '@waves/core';
import { Row, Sheet, Text, useTheme } from '@waves/ui';

import { CategoryChoices, useRankedCategoryCatalog } from '@/components/Category';
import { useStrings } from '@/i18n';

/** How many of the catalog's own entries get their own circle before "More". */
const SHOWN = 5;

export function QuickCategoryRow({
  value,
  meta,
  onChange,
}: {
  value: string | null;
  meta: CategoryMeta | null;
  onChange: (key: string | null, meta: CategoryMeta | null) => void;
}) {
  const theme = useTheme();
  const soft = theme.color.brandSoft;
  const accent = theme.color.brand;
  const { t } = useStrings();
  const { visible } = useRankedCategoryCatalog();
  const [sheetOpen, setSheetOpen] = useState(false);

  // The live catalog first — that is where a renamed or re-tinted custom tag
  // lives — and the snapshot handed in as a fallback for the one case the
  // catalog cannot answer: a custom tag deleted since this was chosen. Null
  // is "nothing picked", not "picked something gone", so it still falls
  // through to nothing selected rather than resolving to "Other".
  const chosen = value
    ? (visible.find((entry) => entry.key === value) ?? resolveCategory(value, meta))
    : null;
  // With no label naming the choice, a pick from "More" takes the last circle
  // so the row always shows what is selected.
  const shown: ((typeof visible)[number] | ResolvedCategory)[] = visible.slice(0, SHOWN);
  if (chosen && !shown.some((entry) => entry.key === chosen.key)) {
    shown[shown.length - 1] = chosen;
  }

  const choose = (key: string, nextMeta: CategoryMeta | null): void => {
    // A second tap on what is already chosen is how an optional field goes
    // back to unset — there is no other control here for "never mind".
    if (key === value) onChange(null, null);
    else onChange(key, nextMeta);
    setSheetOpen(false);
  };

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: theme.color.text }}>
        {t.quickExpense.category}{' '}
        <Text style={{ fontSize: 13, fontWeight: '400', color: theme.color.textMuted }}>
          {t.quickExpense.categoryOptional}
        </Text>
      </Text>

      <Row
        style={{ gap: theme.spacing.xs, alignItems: 'flex-start' }}
        accessibilityRole="radiogroup"
      >
        {shown.map((entry) => {
          const selected = entry.key === value;
          const tint = theme.tint[entry.tint];
          const entryMeta: CategoryMeta | null = entry.custom
            ? { label: entry.label, icon: entry.icon, tint: entry.tint }
            : null;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="radio"
              // A radio's state is read through `checked`, not `selected` —
              // VoiceOver/TalkBack say nothing about which one is chosen
              // without it.
              accessibilityState={{ checked: selected }}
              accessibilityLabel={entry.label}
              onPress={() => choose(entry.key, entryMeta)}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: 'center',
                gap: 4,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View
                style={{
                  width: '100%',
                  height: 48,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: tint.bg,
                  borderWidth: selected ? 1.5 : 0,
                  borderColor: accent,
                }}
              >
                <Ionicons
                  name={entry.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={tint.ink}
                />
              </View>
              {/* Wraps to two lines rather than truncating: "Food & drink". A single long word
                  ("Lebensmittel") shrinks instead of breaking in the middle. */}
              <Text
                numberOfLines={entry.label.includes(' ') ? 2 : 1}
                adjustsFontSizeToFit={!entry.label.includes(' ')}
                minimumFontScale={0.75}
                style={{
                  fontSize: 12,
                  // Two lines tall for every label, so a wrapped "Food & drink" does not
                  // make its neighbours look uneven.
                  minHeight: 30,
                  textAlign: 'center',
                  fontWeight: selected ? '700' : '500',
                  color: selected ? accent : theme.color.textMuted,
                }}
              >
                {entry.label}
              </Text>
            </Pressable>
          );
        })}

        {/* The catalog's own chip picker, in a sheet rather than a scrolling
            row — a quick add is a glance, not a second place to browse the
            whole list of ten-plus tags. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.quickExpense.moreCategories}
          onPress={() => setSheetOpen(true)}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: 'center',
            gap: 4,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View
            style={{
              width: '100%',
              height: 48,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: soft,
            }}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={theme.color.textMuted} />
          </View>
          <Text
            numberOfLines={2}
            style={{
              fontSize: 12,
              minHeight: 30,
              textAlign: 'center',
              fontWeight: '500',
              color: theme.color.textMuted,
            }}
          >
            {t.quickExpense.moreCategories}
          </Text>
        </Pressable>
      </Row>

      {sheetOpen ? (
        <Sheet visible onClose={() => setSheetOpen(false)} title={t.whatFor}>
          <CategoryChoices value={value} onChange={choose} />
        </Sheet>
      ) : null}
    </View>
  );
}
