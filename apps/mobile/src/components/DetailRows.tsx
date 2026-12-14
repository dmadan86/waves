import { type ReactNode, Children, Fragment, isValidElement } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

/**
 * The app's one way of stating a fact about a thing, and letting it be changed.
 *
 * This is the shape the expense screen settled on — a glyph and a muted label
 * on the left, the current value on the right, hairlines between — and it is
 * the shape the new-group screen now wears too. It used to live inline in
 * `expense/[expenseId].tsx` as `DetailLine`, where it could only ever describe a
 * bill; a second screen wanting the same idiom would have had to copy fourteen
 * lines of markup, and the two would have drifted the first time either was
 * touched. So it moved here instead of being duplicated.
 *
 * The glyph is what makes a stack of these scannable: four rows of grey words
 * read as a paragraph, where four marked rows read as a list you can find your
 * place in. It is not decoration — the split row's icon is the same one the
 * expense form's chips wear, so "how was this split" is answered by a mark as
 * well as by a word.
 *
 * Two things distinguish this from `ListRow` in @waves/ui, which is the other
 * row in the app and is deliberately not this one. `ListRow` is a list *entry*
 * — a thing, with a name and a subtitle, that you open. This is an *attribute* —
 * a named fact with a value, that you change in place. And this one takes an
 * Ionicons glyph name, which is why it is here in the app rather than in
 * @waves/ui: that package takes no icon dependency, by design, and every
 * component there that draws a glyph takes it as a render prop instead.
 *
 * It used to have a twin. `SettingRow`, in `expense/SheetOverlay.tsx`, drew the
 * same pair the other way up — the field's name in full body weight on the
 * left, the answer muted on the right, the glyph beside the answer — and the
 * expense form, the capture form (as `FieldRow`, a third shape again) and the
 * private ledger all wore that one while the expense *screen* wore this. Which
 * meant filing a bill and reading it back afterwards looked like two different
 * applications, and a person who had just chosen a date on one screen had to
 * re-find it on the other.
 *
 * They are one row, not two, and this is the way up that survives: what you go
 * looking for in a stack of facts is the answers, so the answers are the loud
 * half and the names are the quiet index down the left. That is as true of a
 * form as of a receipt — the only difference between the two is `onPress`,
 * which this row already models, and which is what earns the chevron.
 *
 * Two things came across from the twin when it was folded in. `iconColor`,
 * because the glyph is not always the *field's* mark: a category row wears the
 * tag's own icon in the tag's own ink, and the split row on the expense screen
 * wears the split's. And the proportional shrink below, which is the bug that
 * twin had already been through.
 */
export function DetailRow({
  icon,
  iconColor,
  label,
  subtitle,
  value,
  placeholder = false,
  trailing,
  onPress,
  expanded,
  accessibilityLabel,
  accessibilityHint,
  tint,
  dense = false,
  stacked = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  /** When the glyph belongs to the *answer* rather than to the question — a
   *  category tag's own ink, brand green for a destination that has been picked
   *  — say so here. Left off, it is the muted grey every plain field mark
   *  wears, which is what a row naming a fact rather than colouring one wants. */
  iconColor?: string;
  label: string;
  /** One line under the label, for a fact whose name does not explain it —
   *  "simplify debts" being the case this exists for. Most rows need none, and
   *  a row with one gives up the right-aligned value's share of the width. */
  subtitle?: string;
  /** The fact's current value, as one line. Omitted when `trailing` says it. */
  value?: string;
  /** True when `value` is a prompt ("Add") rather than an answer, so it is
   *  drawn as faint the way an unfilled input's placeholder is. */
  placeholder?: boolean;
  /** A control that states the value itself — a toggle, say — instead of a word.
   *  Mutually exclusive with `value` in practice; the row draws both if given
   *  both, which is a caller's mistake rather than a supported layout. */
  trailing?: ReactNode;
  /** Makes the row tappable and gives it a chevron. Left off, the row is a
   *  read-only statement — which is exactly what the expense screen wants. */
  onPress?: () => void;
  /** When the row's editor unfolds in place rather than pushing a screen, this
   *  says whether it is open: the chevron then points down/up like a
   *  disclosure, instead of forward like a door. Left undefined, it is a door. */
  expanded?: boolean;
  /** What a screen reader hears. Required on a tappable row, because "Kind" on
   *  its own does not say what the row currently holds — the value is drawn to
   *  the right of the label, and a reader that stops at the label learns half
   *  of it. */
  accessibilityLabel?: string;
  /** What a tap does, when the chevron alone does not say it — "Double tap to
   *  change" on a fact that opens a pop-up rather than a screen. */
  accessibilityHint?: string;
  /** The form look (Save an expense): the glyph sits in a disc of this tint,
   *  and the label reads as the row's title — bold, in full ink — over its
   *  subtitle, rather than as a muted caption. */
  tint?: { bg: string; ink: string };
  /** The "Save an expense" card's own rows: a smaller 28pt disc and tighter
   *  vertical padding, so five or six facts read as one dense list rather
   *  than a stack of 68pt rows. Still floored at 48pt — a touch target, not a
   *  suggestion — just no taller than it has to be. The group add-expense
   *  card wears it too, for the same reason; the plain expense screen keeps
   *  the roomier row this started as. */
  dense?: boolean;
  /** The group add-expense card's look: a 40pt tinted disc, the label as a small
   *  muted caption over the value in bold, and the chevron at the far end. The
   *  value sits under its label instead of opposite it. Needs `tint`. */
  stacked?: boolean;
}) {
  const theme = useTheme();
  const chevron = onPress
    ? expanded === undefined
      ? directionalIcon('chevron-forward')
      : expanded
        ? 'chevron-up'
        : 'chevron-down'
    : null;
  // At big text a label and its value cannot share one line without a word
  // breaking in half ("Dat/e") or the answer being cut. Stack them instead: the
  // label over the value, each free to wrap.
  const bigText = useWindowDimensions().fontScale > 1.15;
  const asStack = stacked || (bigText && !subtitle);
  const discSize = stacked ? 40 : dense ? 28 : 44;

  const stackedContent = (
    <Row
      style={{
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        minHeight: 56,
      }}
    >
      {tint || stacked ? (
        <View
          style={{
            width: discSize,
            height: discSize,
            borderRadius: discSize / 2,
            backgroundColor: tint?.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={iconSize.md} color={iconColor ?? tint?.ink} />
        </View>
      ) : (
        <Ionicons name={icon} size={iconSize.md} color={iconColor ?? theme.color.textMuted} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" tone="muted" numberOfLines={stacked ? 1 : 2}>
          {label}
        </Text>
        {value === undefined ? null : (
          <Text
            variant={stacked ? 'subheading' : 'body'}
            tone={placeholder ? 'muted' : undefined}
            numberOfLines={stacked ? 1 : 3}
          >
            {value}
          </Text>
        )}
      </View>
      {trailing}
      {chevron ? (
        <Ionicons name={chevron} size={iconSize.base} color={theme.color.textFaint} />
      ) : null}
    </Row>
  );

  const content = asStack ? (
    stackedContent
  ) : (
    <Row
      style={{
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingVertical: dense ? theme.spacing.sm : theme.spacing.md,
        // A tappable row is a target before it is a statement, so it is
        // floored at the platform minimum even when its one line of text is
        // shorter — 48pt for the dense card, 44pt everywhere else.
        minHeight: onPress ? (dense ? 48 : 44) : undefined,
      }}
    >
      <Row
        style={{
          alignItems: 'center',
          gap: theme.spacing.sm,
          // A bare label is as wide as its word and the value takes the rest;
          // a label with a hint under it is the wordy half, so it takes the
          // room instead and the value shrinks around it.
          //
          // Either way it *can* shrink, which it could not before the forms
          // moved onto this row. Their labels are not nouns like "Date" but
          // whole questions — "What kind of expense" — and in Tamil or Arabic
          // either half can outrun a narrow phone on its own. A label pinned at
          // `flexShrink: 0` simply pushed the value off the end of the row, so
          // the question and the chevron were drawn with nothing between them.
          // `minWidth: 0` is what lets a flex child go narrower than its text at
          // all; without it the shrink is declared and never happens.
          flexShrink: 1,
          minWidth: 0,
          flex: subtitle ? 1 : undefined,
        }}
      >
        {tint ? (
          <View
            style={{
              width: discSize,
              height: discSize,
              borderRadius: discSize / 2,
              backgroundColor: tint.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={icon}
              size={dense ? iconSize.base : iconSize.lg}
              color={iconColor ?? tint.ink}
            />
          </View>
        ) : (
          <Ionicons name={icon} size={iconSize.md} color={iconColor ?? theme.color.textMuted} />
        )}
        <View style={{ gap: 2, flexShrink: 1 }}>
          {tint ? (
            <Text variant="body" numberOfLines={1} style={{ fontWeight: '600' }}>
              {label}
            </Text>
          ) : (
            <Text variant="caption" tone="muted">
              {label}
            </Text>
          )}
          {subtitle ? (
            <Text variant={tint ? 'caption' : 'micro'} tone="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </Row>
      {/* Both halves shrink from a *content* basis, never from the zero basis
          `flex: 1` means in React Native. With a zero basis there is no free
          space left to grow back from once the label's own text has taken the
          row, and the answer settles at zero width — the question and the
          chevron drawn with nothing between them. A truncated answer is a worse
          row than a full one; no answer at all is not a row. */}
      <Row
        style={{
          alignItems: 'center',
          gap: theme.spacing.xs,
          flexShrink: 1,
          flexBasis: 'auto',
          minWidth: 0,
          justifyContent: 'flex-end',
        }}
      >
        {value === undefined ? null : (
          <Text
            variant="body"
            tone={placeholder ? 'muted' : undefined}
            numberOfLines={1}
            style={{ flexShrink: 1, minWidth: 0, textAlign: 'right' }}
          >
            {value}
          </Text>
        )}
        {trailing}
        {chevron ? (
          <Ionicons name={chevron} size={iconSize.base} color={theme.color.textFaint} />
        ) : null}
      </Row>
    </Row>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      // Only claimed when the row actually folds something out. A row that
      // pushes a screen is not expandable, and announcing it as collapsed says
      // there is something here to unfold that never will.
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      accessibilityLabel={accessibilityLabel ?? `${label}${value ? `, ${value}` : ''}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {content}
    </Pressable>
  );
}

/**
 * A stack of {@link DetailRow}s with a hairline between each pair.
 *
 * The divider belongs to the gap, not to the row — a row that drew its own
 * would leave a stray line under the last one, and every caller stitching them
 * in by hand is how the expense screen ended up with four copies of the same
 * one-pixel `View`. Non-element children (a `null` from a conditional row) are
 * dropped before the count, so a trip-only row that is absent takes its divider
 * with it rather than leaving two lines with nothing between them.
 *
 * This draws no background of its own: the caller wraps it in whatever surface
 * the screen uses, so the same stack sits on a Card here and a tinted panel
 * there without the rows knowing.
 */
export function DetailRows({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? <View style={{ height: 1, backgroundColor: theme.color.border }} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}
