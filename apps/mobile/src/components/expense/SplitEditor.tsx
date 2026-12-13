/**
 * The split editor's pieces, shared by the full expense editor and the split
 * pop-up on the expense screen.
 *
 * Two pieces rather than one because the full editor puts "who paid" between
 * them: the row of split kinds sits under its heading, the payer card follows,
 * and the list of people with their figures comes after. The pop-up stacks the
 * two directly. Either way it is the same controls, the same keypads and the
 * same error line, so a split changed in the pop-up reads exactly like one
 * changed on the full screen.
 */

import { useCallback, useEffect, useRef } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import {
  currencySymbol,
  sanitiseMinorInput,
  type CurrencyCode,
  type GroupUnits,
  type MemberId,
} from '@waves/core';
import { amountKeyboard, Chip, iconSize, MoneyText, Row, Text, useTheme } from '@waves/ui';

import { splitIcon } from '@/components/expense/splitIcon';
import { displayName, isGhost, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { familyRows } from '@/lib/families';
import { useReducedMotion } from '@/lib/reducedMotion';
import { SplitKind, type SplitEntries } from '@/lib/split';
import { PersonChip } from '@/components/calmScreens/AddExpenseCalm';
import { PersonAvatar } from '@/components/PersonAvatar';

/**
 * The number beside one person in a weighted or exact split.
 *
 * Its own component for two reasons. The obvious one: three kinds of field with
 * three keypads, three suffixes and three spoken labels is a lot of ternaries to
 * read inside a list of people. The load-bearing one: an exact field is *money*,
 * so it has to sanitise each keystroke against the expense's currency — and
 * doing that in the screen's own render meant `currency` was captured by a
 * closure the React Compiler could not prove safe, which cost the split preview
 * and the params their memoisation ("existing memoization could not be
 * preserved"). Held here, the currency is a prop this component reads, and the
 * screen above keeps its memos.
 */
export function SplitEntryField({
  kind,
  currency,
  value,
  onChange,
  name,
}: {
  kind: SplitKind;
  currency: string;
  value: string;
  /** Called with the text as it should be stored — already sanitised for money. */
  onChange: (text: string) => void;
  /** Whose figure this is, for the spoken label. */
  name: string;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const exact = kind === SplitKind.Exact;
  const percent = kind === SplitKind.Percent;

  return (
    <Row style={{ gap: 2, alignItems: 'center', flexGrow: 0, flexShrink: 0 }}>
      <TextInput
        value={value}
        onChangeText={(text) =>
          // Money is cleaned on the way in — the currency decides whether a
          // decimal point is offered at all, and a second one never lands in the
          // field. A weight or a percentage is stored as typed and judged by
          // `splitProblem`, which refuses rather than trims.
          onChange(exact ? sanitiseMinorInput(text, currency as CurrencyCode) : text)
        }
        keyboardType={
          // Shares and percent both take a fraction now — "1.5" shares, "33.33"
          // percent — so both get the keypad with a decimal point on it.
          exact ? amountKeyboard(currency as CurrencyCode) : 'decimal-pad'
        }
        selectTextOnFocus
        placeholder={kind === SplitKind.Shares ? '1' : '0'}
        placeholderTextColor={theme.color.textFaint}
        accessibilityLabel={
          exact
            ? fill(t.expense.exactShareLabel, { name })
            : percent
              ? `${name}'s percentage`
              : `${name}'s shares`
        }
        style={{
          // An amount needs more room than a weight: two decimals and a
          // thousands' worth of digits do not fit in 72.
          width: exact ? 104 : 72,
          // A 44pt floor makes the field a real tap target; `textAlignVertical`
          // keeps the digit centred in the taller box on Android.
          minHeight: 44,
          fontSize: 16,
          fontWeight: '700',
          textAlign: 'right',
          textAlignVertical: 'center',
          color: theme.color.text,
          backgroundColor: theme.color.bg,
          borderRadius: theme.radius.sm,
          paddingVertical: theme.spacing.sm,
          paddingHorizontal: theme.spacing.sm,
        }}
      />
      <Text variant="micro" tone="muted">
        {percent ? '%' : exact ? currencySymbol(currency) : '×'}
      </Text>
    </Row>
  );
}

/** Breathing room kept between a revealed chip and the edge of the lane. */
const CHIP_REVEAL_PADDING = 16;

/**
 * The four ways to split, as one scrolling lane of chips — word plus glyph, the
 * glyph being what the expense screen's split row wears afterwards. The lane
 * scrolls rather than wraps: four labelled modes do not fit one narrow line in
 * every language, and a fourth chip alone on a second row reads as broken.
 *
 * Built on `Chip` rather than the generic `ChipRow` because the selected chip
 * must always be scrolled fully into view — a tap on "Exact" used to select it
 * while leaving it clipped in the overflow, which looks like the tap did
 * nothing. Each chip reports its own x/width on layout; the lane scrolls to
 * whichever one is selected, with a little padding so it never sits flush
 * against the edge. That has to run on first paint too — opening an already
 * "Exact" expense must not leave it off-screen either.
 */
export function SplitKindChips({
  value,
  onChange,
  allowExact = true,
}: {
  value: SplitKind;
  onChange: (next: SplitKind) => void;
  allowExact?: boolean;
}): React.JSX.Element {
  const { t } = useStrings();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<ScrollView>(null);
  const viewportWidthRef = useRef(0);
  const contentWidthRef = useRef(0);
  const chipLayoutsRef = useRef<Partial<Record<SplitKind, { x: number; width: number }>>>({});

  const options = [
    SplitKind.Equal,
    SplitKind.Shares,
    SplitKind.Percent,
    ...(allowExact ? [SplitKind.Exact] : []),
  ].map((kind) => ({
    value: kind,
    label:
      kind === SplitKind.Equal
        ? t.expense.equally
        : kind === SplitKind.Shares
          ? t.expense.shares
          : kind === SplitKind.Percent
            ? t.expense.percent
            : t.expense.exactly,
    icon: (color: string) => <Ionicons name={splitIcon(kind)} size={iconSize.md} color={color} />,
  }));

  const revealChip = useCallback(
    (kind: SplitKind, animated: boolean) => {
      const layout = chipLayoutsRef.current[kind];
      const scrollView = scrollRef.current;
      const viewportWidth = viewportWidthRef.current;
      if (!layout || !scrollView || viewportWidth <= 0) return;
      const maxScroll = Math.max(0, contentWidthRef.current - viewportWidth);
      // Lands the chip's left edge `CHIP_REVEAL_PADDING` in from the lane's
      // left edge, clamped to what the lane can actually scroll — a chip near
      // either end does not try to scroll past the content it has. A chip
      // wide enough (a long translated label) that the left-aligned target
      // would still clip its right edge instead lands flush against the
      // lane's right edge, by the same padding.
      const leftTarget = layout.x - CHIP_REVEAL_PADDING;
      const rightTarget = layout.x + layout.width + CHIP_REVEAL_PADDING - viewportWidth;
      const target = Math.min(Math.max(Math.max(leftTarget, rightTarget), 0), maxScroll);
      scrollView.scrollTo({ x: target, animated: animated && !reduceMotion });
    },
    [reduceMotion],
  );

  // The selected chip changing — by a tap, or by opening with a non-default
  // value already set — must always end with it fully on screen.
  useEffect(() => {
    revealChip(value, true);
  }, [value, revealChip]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => {
        viewportWidthRef.current = event.nativeEvent.layout.width;
        // A viewport resize (rotation, a split-view resize) can newly clip a
        // selected chip whose own layout and `value` never changed, so the
        // value-change effect above would not retry it — retry here instead.
        revealChip(value, false);
      }}
      onContentSizeChange={(width) => {
        contentWidthRef.current = width;
        revealChip(value, false);
      }}
      contentContainerStyle={{ gap: theme.spacing.sm, paddingRight: theme.spacing.xl }}
    >
      {options.map((option) => (
        <View
          key={option.value}
          onLayout={(event) => {
            chipLayoutsRef.current[option.value] = {
              x: event.nativeEvent.layout.x,
              width: event.nativeEvent.layout.width,
            };
            // First paint of the chip that is already selected (e.g. opening a
            // saved "Exact" expense) must land in view without waiting for a
            // tap — the layout above may resolve after the viewport's own.
            if (option.value === value) revealChip(value, false);
          }}
        >
          <Chip
            label={option.label}
            icon={option.icon}
            selected={option.value === value}
            onPress={() => {
              // Pressing the chip that is already selected leaves `value`
              // unchanged, so the value-change effect above never runs — if
              // the user scrolled until it was partly clipped and tapped its
              // visible sliver, reveal it directly rather than relying on
              // that effect.
              revealChip(option.value, true);
              onChange(option.value);
            }}
            repeatable
          />
        </View>
      ))}
    </ScrollView>
  );
}

/** The ways to split, in the order the controls list them. */
const SPLIT_KINDS = [
  SplitKind.Equal,
  SplitKind.Shares,
  SplitKind.Percent,
  SplitKind.Exact,
] as const;

/**
 * The four ways to split as one segmented control: a light track with the
 * chosen way filled in the brand colour — the group add-expense look. Each
 * segment is word plus glyph and takes an equal share of the track, shrinking
 * its label rather than scrolling, so all four stay in view on a phone.
 */
export function SplitKindSegments({
  value,
  onChange,
  allowExact = true,
}: {
  value: SplitKind;
  onChange: (next: SplitKind) => void;
  allowExact?: boolean;
}): React.JSX.Element {
  const { t } = useStrings();
  const theme = useTheme();
  const labelOf = (kind: SplitKind): string =>
    kind === SplitKind.Equal
      ? t.expense.equally
      : kind === SplitKind.Shares
        ? t.expense.shares
        : kind === SplitKind.Percent
          ? t.expense.percent
          : t.expense.exactly;
  return (
    <Row
      accessibilityRole="radiogroup"
      style={{
        padding: 4,
        gap: 2,
        borderRadius: theme.radius.md,
        backgroundColor: theme.color.surfaceMuted,
      }}
    >
      {SPLIT_KINDS.filter((kind) => allowExact || kind !== SplitKind.Exact).map((kind) => {
        const selected = kind === value;
        const ink = selected ? theme.color.onBrand : theme.color.textMuted;
        return (
          <Pressable
            hitSlop={{ top: 2, bottom: 2 }}
            key={kind}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, selected }}
            accessibilityLabel={labelOf(kind)}
            onPress={() => onChange(kind)}
            style={({ pressed }) => ({
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              minHeight: 40,
              paddingHorizontal: theme.spacing.xs,
              borderRadius: theme.radius.sm,
              backgroundColor: selected ? theme.color.brand : 'transparent',
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Ionicons name={splitIcon(kind)} size={iconSize.base} color={ink} />
            <Text
              variant="caption"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={{ color: ink, fontWeight: selected ? '700' : '500', flexShrink: 1 }}
            >
              {labelOf(kind)}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

/**
 * Everybody in the group, each ticked in or out of the split, with the figure
 * field beside the ticked ones on a weighted or exact split and what each is
 * down for under their name. The name toggles; the field beside it must not, or
 * nobody could tap into it without dropping the person. The split's own
 * complaint, when it does not add up, is the last line.
 *
 * Drawn bare — the caller puts it on whatever surface it sits on (a Card on the
 * full editor, the sheet's own card in the pop-up).
 */
export function SplitParticipants({
  members,
  viewerId,
  participants,
  onToggle,
  splitKind,
  entries,
  onEntryChange,
  currency,
  amount,
  lineAmount,
  splitIssue,
  onSelectAll,
  units,
  onToggleFamily,
  calm = false,
}: {
  members: readonly MemberRow[];
  viewerId: string | null | undefined;
  participants: readonly MemberId[];
  onToggle: (memberId: MemberId) => void;
  splitKind: SplitKind;
  entries: SplitEntries;
  onEntryChange: (memberId: MemberId, text: string) => void;
  currency: string;
  amount: bigint;
  lineAmount: (memberId: MemberId) => bigint;
  splitIssue: string | null;
  /** The group add-expense look: a bolder heading with a "Select all" link, the
   *  people on hairline-separated rows, each share in the brand colour. Left
   *  off, the list is the plain one the split pop-up uses. */
  onSelectAll?: () => void;
  /** Split by family: the people are listed under their family, each family
   *  with one tick for all of its members and its subtotal; everyone in no
   *  family follows under "On their own". Null or absent lists people flat. */
  units?: GroupUnits | null;
  /** Ticks a whole family in (or, when all of them are in, out). */
  onToggleFamily?: (memberIds: readonly MemberId[]) => void;
  /** The calm screens' look for an equal split of people: avatar chips with a check and the share. */
  calm?: boolean;
}): React.JSX.Element {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const card = onSelectAll !== undefined;
  const grouped = units ? familyRows(units, members) : null;

  const memberRow = (member: MemberRow, index: number, inFamily: boolean): React.JSX.Element => {
    const selected = participants.includes(member.id);
    const name = displayName(member, viewerId);
    return (
      <View
        key={member.id}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          // The avatar is 38pt and the share field has a 44pt floor, so the
          // row is tall enough to tap without padding stretching it.
          paddingVertical: card ? theme.spacing.sm : theme.spacing.xs,
          // A family's people sit in from its header; their hairlines stay.
          paddingStart: inFamily ? theme.spacing.xl : 0,
          ...(card && (index > 0 || inFamily)
            ? { borderTopWidth: 1, borderTopColor: theme.color.border }
            : null),
        }}
      >
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }}
          accessibilityLabel={name}
          onPress={() => onToggle(member.id)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            flex: 1,
          }}
        >
          <PersonAvatar
            member={member}
            name={displayName(member)}
            ghost={isGhost(member)}
            size={card && !inFamily ? 44 : 38}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="subheading" numberOfLines={1}>
              {name}
              {inFamily &&
              units &&
              Object.values(units).some((unit) => unit.weights?.[member.id] === 0.5)
                ? ' ½'
                : ''}
            </Text>
            {selected && amount > 0n ? (
              <MoneyText
                amount={lineAmount(member.id)}
                currency={currency}
                locale={locale}
                variant="caption"
                // This person's share = money owed toward the bill, so it
                // wears the owe colour, matching the who-owes-what list.
                // Forced red: a positive share would read as "owed to you"
                // under sign-derived colour. The group add-expense card
                // draws it in the brand colour instead, as the rest of that
                // card's figures are.
                tone={card ? 'brand' : 'negative'}
              />
            ) : null}
          </View>
        </Pressable>

        {splitKind !== SplitKind.Equal && selected && !inFamily ? (
          <SplitEntryField
            kind={splitKind}
            currency={currency}
            value={entries[member.id] ?? ''}
            onChange={(text) => onEntryChange(member.id, text)}
            name={name}
          />
        ) : null}

        <Pressable accessible={false} onPress={() => onToggle(member.id)} hitSlop={8}>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={iconSize.xl}
            color={selected ? theme.color.brand : theme.color.textFaint}
          />
        </Pressable>
      </View>
    );
  };

  return (
    <View style={{ gap: card ? 0 : theme.spacing.sm }}>
      <Row
        style={{
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: card ? theme.spacing.xs : 0,
        }}
      >
        <Text variant={card ? 'subheading' : 'caption'} tone={card ? undefined : 'muted'}>
          {t.expense.splitBetween}
        </Text>
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <Text variant={card ? 'caption' : 'micro'} tone="muted">
            {t.expense.ofCount
              .replace('{chosen}', String(participants.length))
              .replace('{total}', String(members.length))}
          </Text>
          {card ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.expense.selectAll}
              onPress={onSelectAll}
              hitSlop={10}
            >
              <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                {t.expense.selectAll}
              </Text>
            </Pressable>
          ) : null}
        </Row>
      </Row>

      {grouped ? (
        <>
          {grouped.families
            .filter((family) => family.members.length > 0)
            .map((family, index) => {
              const ids = family.members.map((member) => member.id);
              const chosen = ids.filter((id) => participants.includes(id));
              const allIn = chosen.length === ids.length;
              const subtotal = chosen.reduce((sum, id) => sum + lineAmount(id), 0n);
              return (
                <View key={`family-${family.id}`}>
                  {/* The family's own row: one tick for everyone in it, and
                      what the family as a whole is down for. */}
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: allIn }}
                    accessibilityLabel={family.unit.name}
                    onPress={() => onToggleFamily?.(ids)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.spacing.md,
                      paddingVertical: theme.spacing.sm,
                      ...(index > 0
                        ? { borderTopWidth: 1, borderTopColor: theme.color.border }
                        : null),
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brandSoft,
                      }}
                    >
                      <Ionicons
                        name="people-outline"
                        size={iconSize.lg}
                        color={theme.color.brand}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text variant="subheading" numberOfLines={1}>
                        {family.unit.name}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {plural(locale, ids.length, t.families.people)}
                      </Text>
                    </View>
                    {chosen.length > 0 && amount > 0n ? (
                      <MoneyText
                        amount={subtotal}
                        currency={currency}
                        locale={locale}
                        tone="brand"
                      />
                    ) : null}
                    <Ionicons
                      name={allIn ? 'checkmark-circle' : 'ellipse-outline'}
                      size={iconSize.xl}
                      color={allIn ? theme.color.brand : theme.color.textFaint}
                    />
                  </Pressable>
                  {chosen.length > 0 && splitKind !== SplitKind.Equal ? (
                    <SplitEntryField
                      kind={splitKind}
                      currency={currency}
                      value={entries[family.id] ?? ''}
                      onChange={(text) => onEntryChange(family.id, text)}
                      name={family.unit.name}
                    />
                  ) : null}
                  {family.members.map((member, memberIndex) =>
                    memberRow(member, memberIndex, true),
                  )}
                </View>
              );
            })}
          {grouped.onTheirOwn.length > 0 ? (
            <Text
              variant="caption"
              tone="muted"
              style={{ paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xs }}
            >
              {t.families.onTheirOwn}
            </Text>
          ) : null}
          {grouped.onTheirOwn.map((member, index) => memberRow(member, index, false))}
        </>
      ) : calm && splitKind === SplitKind.Equal ? (
        <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {members.map((member) => {
            const selected = participants.includes(member.id);
            const name = displayName(member, viewerId);
            return (
              <PersonChip
                key={member.id}
                member={member}
                name={name}
                ghost={isGhost(member)}
                selected={selected}
                role="checkbox"
                label={name}
                onPress={() => onToggle(member.id)}
                sub={
                  selected ? (
                    <MoneyText
                      amount={amount > 0n ? lineAmount(member.id) : 0n}
                      currency={currency}
                      locale={locale}
                      variant="micro"
                      tone="muted"
                    />
                  ) : undefined
                }
              />
            );
          })}
        </Row>
      ) : (
        members.map((member, index) => memberRow(member, index, false))
      )}

      {splitIssue ? (
        <Text
          variant="micro"
          tone="negative"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {splitIssue}
        </Text>
      ) : null}
    </View>
  );
}
