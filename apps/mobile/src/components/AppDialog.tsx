/**
 * The app's own dialog — the surface that replaced `Alert.alert` everywhere
 * (A66).
 *
 * The native alert was a different application's window borrowed for a moment:
 * a grey slab with square corners and two identical teal capitals, sitting over
 * a screen of rounded cards, brand purple and tinted danger rows. It also could
 * not be told anything but strings, which is how the delete-group warning came
 * to render four real debts — names and rupee amounts — as one undifferentiated
 * paragraph. Money in a list should look like money in a list.
 *
 * So this is built out of the parts every other surface in the app is built
 * out of: `Sheet` and `Popup` for the motion, `Button` for the doors, `Callout`
 * for the last word, `MoneyText` for the amounts. It renders what
 * {@link DialogRequest} describes and calls back with the door that was taken;
 * every decision about *which* surface, and about what happens when two
 * questions arrive at once, is in `lib/dialogQueue` where it can be tested.
 *
 * Three shape rules, each taken from what the reference apps do:
 *
 * 1. **Weight follows consequence.** The irreversible door is the filled red
 *    button and it comes first; the way out is the soft full-width one under
 *    the thumb. Nextdoor's "Delete post?", Peerspace's "Delete this board",
 *    Instacart's "Remove a member" and Lyft's "delete this family" all draw it
 *    this way, and it is the hierarchy PR #747 already set for sign-out. The
 *    native alert's two same-coloured capitals are what this exists to stop.
 * 2. **The door says what it does.** "Delete family", "Remove goal", "Yes,
 *    delete this board" — never "OK". A screen reader hears the verb and its
 *    object, which is the whole warning for somebody who cannot see the title.
 * 3. **Consequences are shown, not summarised.** Cash App's "Remove goal"
 *    lists what happens as rows; Acorns' "Close your Invest account" lists the
 *    balances with their amounts aligned. A request carrying `rows` gets the
 *    same treatment, with the amounts drawn by `MoneyText` so they keep their
 *    colour and their spoken label.
 *
 * This lives in the app rather than in `@waves/ui` because it needs the app's
 * words: the default cancel label, the scrim's close label, and the plural
 * "and 3 more" all come from `useStrings`, and a design-system component that
 * took eleven strings as props would push that decision back out to the
 * forty-odd call sites this exists to shorten. The primitives it is made of are
 * all still in the design system.
 */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  Button,
  Callout,
  iconSize,
  MoneyText,
  Popup,
  Row,
  Sheet,
  Text,
  useSingleAction,
  useTheme,
  type ButtonVariant,
} from '@waves/ui';

import { useStrings } from '@/i18n';
import {
  DIALOG_CANCEL,
  DIALOG_CONFIRM,
  presentationFor,
  type DialogAction,
  type DialogChoice,
  type DialogPresentation,
  type DialogRequest,
  type DialogSlot,
} from '@/lib/dialogQueue';

/**
 * How much of the window the scrolling middle may take.
 *
 * Points, never a percentage. A percentage `maxHeight` resolves against a
 * parent with no height of its own inside these surfaces and silently does
 * nothing — the bug PR #747 hit, where the sign-out sheet promised a list and
 * drew it off the bottom edge. The sheet gets more room than the centred card
 * because it is anchored to an edge and only has to leave the title and the
 * doors visible; the card has to leave a gutter at both ends.
 */
const BODY_FRACTION = { sheet: 0.46, popup: 0.38 } as const;

/**
 * How much of the window a whole dialog may take.
 *
 * The sheet is anchored to the bottom edge and only has to leave enough of the
 * screen behind it to read as an overlay. The centred card has to leave a
 * gutter at *both* ends, and — unlike the sheet — had no bound at all until a
 * review caught it: `Popup` centres its child and lets it be any height, so a
 * dialog that outgrew the window bled off the top and the bottom with nothing
 * to scroll. Both numbers are here rather than one being implicit.
 */
const SURFACE_FRACTION = { sheet: 0.88, popup: 0.8 } as const;

/**
 * The mark a destructive dialog wears — the round tinted chip this app already
 * puts at the head of a settings row and a risk line, in the negative pair.
 *
 * Only a destructive dialog gets one. Notion and Fabric draw their delete
 * dialogs bare, and they are right to: a warning icon on every dialog is a
 * warning icon nobody reads. Lyft, Cash App and Too Good To Go put one on the
 * dialogs that end something, which is the distinction worth drawing.
 */
function DialogMark() {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: theme.radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.negativeSoft,
      }}
    >
      <Ionicons name="alert-circle" size={iconSize.md} color={theme.color.negative} />
    </View>
  );
}

/**
 * Which button a door is drawn as — a plain map, with no reference to where the
 * door sits in the list.
 *
 * Order used to decide it, and order is the wrong question: the top row of a
 * confirmation is the thing being asked for and should be loud, while the top
 * row of an action list is just the first of several peers. The caller names
 * the weight; this only spells it.
 */
function variantFor(action: DialogAction, illustrated = false): ButtonVariant {
  switch (action.tone) {
    case 'danger':
      return 'danger';
    case 'dangerQuiet':
      return 'ghostDanger';
    case 'quiet':
      return 'secondary';
    case 'ghost':
    case 'outline':
      // The border is added where the button is drawn; the design system has
      // no outlined variant and one sheet is not a reason to grow one.
      return 'ghost';
    case 'primary':
    default:
      // An illustrated dialog asks in the brand colour, as its mockup does.
      return illustrated ? 'brand' : 'primary';
  }
}

/**
 * One big option in a tiled menu: the glyph on top in the brand colour, the
 * label centred and bold beneath it, on a soft brand ground with a thin edge.
 *
 * Two of these side by side is what the photo sheet asks: "Take a photo" and
 * "Choose from gallery" are the same decision with two doors, and two equal
 * squares say so before either label is read. Laid out in a `row`, so in a
 * right-to-left language the pair mirrors with no help from here.
 */
function DialogTile({
  action,
  disabled,
  onPress,
}: {
  action: DialogAction;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const press = useSingleAction(onPress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.sm,
        minHeight: 112,
        paddingVertical: theme.spacing.lg,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border,
        backgroundColor: theme.color.brandSoft,
        opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      })}
    >
      {action.icon ? (
        <Ionicons
          name={action.icon as keyof typeof Ionicons.glyphMap}
          size={iconSize.huge}
          color={theme.color.brand}
        />
      ) : null}
      <Text
        variant="subheading"
        numberOfLines={2}
        style={{ textAlign: 'center', fontWeight: '700' }}
      >
        {action.label}
      </Text>
    </Pressable>
  );
}

/**
 * The dialog's content, shared by both surfaces.
 *
 * Split out so the two `visible` branches below hold no layout of their own —
 * a centred question and a bottom sheet must say exactly the same thing, and
 * the fastest way for them to stop doing that is two copies of this tree.
 */
function DialogContent({
  request,
  bodyMax,
  busy,
  onChoose,
}: {
  request: DialogRequest;
  bodyMax: number;
  busy: boolean;
  onChoose: (choice: DialogChoice) => void;
}) {
  const theme = useTheme();
  const { locale } = useStrings();
  const tone = request.tone ?? 'neutral';
  const rows = request.rows ?? [];
  const art = request.art;
  const centred = art !== undefined;
  // A tiled menu draws its peers as a row of tiles and everything else — the
  // destructive row, the way out — as full-width buttons beneath.
  const tiles = request.actions.filter((action) => action.tile === true);
  const doors = request.actions.filter((action) => action.tile !== true);

  /**
   * Say what is being asked, once, when it arrives.
   *
   * The obvious spelling — `accessibilityRole="alert"` with a label on the
   * container — does nothing: a View is not an accessibility element unless it
   * is also `accessible`, and making it one would swallow the buttons inside it
   * on iOS. So the announcement is spoken directly, the way `Toast` already
   * does it, and the doors stay individually reachable.
   *
   * Keyed on the request object, so a queued dialog promoted into this surface
   * announces itself rather than silently replacing the words on screen.
   */
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(
      request.body ? `${request.title}. ${request.body}` : request.title,
    );
  }, [request]);

  return (
    // `flexShrink` so the surface's own `maxHeight` can actually squeeze this:
    // without it the column is sized by its content and the doors are pushed
    // past the bottom edge of the card at a large text scale.
    <View
      style={{ flexShrink: 1 }}
      // Android reads a live region without being asked; iOS is told above.
      accessibilityLiveRegion="assertive"
    >
      {art ? (
        <Image
          source={art}
          accessible={false}
          resizeMode="contain"
          style={{
            alignSelf: 'center',
            width: '100%',
            height: 160,
            marginBottom: theme.spacing.md,
          }}
        />
      ) : null}
      <Row style={{ gap: theme.spacing.md, marginBottom: theme.spacing.lg }}>
        {tone === 'danger' ? <DialogMark /> : null}
        <View style={{ flex: 1 }}>
          <Text variant="title" style={centred ? { textAlign: 'center' } : undefined}>
            {request.title}
          </Text>
        </View>
      </Row>

      <ScrollView
        // A direct child with `flexGrow: 0` and a definite `maxHeight` in
        // points: the shape that hugs its content and stops. Left to grow it
        // measures short inside a surface that has no height of its own, which
        // is how a list the copy above points at ends up drawn past the bottom.
        style={{ flexGrow: 0, flexShrink: 1, maxHeight: bodyMax }}
        contentContainerStyle={{ gap: theme.spacing.md, paddingBottom: theme.spacing.xs }}
      >
        {request.body ? (
          <Text variant="body" tone="muted" style={centred ? { textAlign: 'center' } : undefined}>
            {request.body}
          </Text>
        ) : null}

        {rows.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {rows.map((row) => (
              // Read as one item: the name and the amount are one fact, and
              // hearing them as two lines loses which belongs to which when
              // there are four of them.
              <Row
                key={row.key}
                accessible
                style={{
                  gap: theme.spacing.md,
                  paddingVertical: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.md,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text variant="body">{row.label}</Text>
                  {row.hint ? (
                    <Text variant="caption" tone="muted">
                      {row.hint}
                    </Text>
                  ) : null}
                </View>
                {row.amount ? (
                  <MoneyText
                    amount={row.amount.minor}
                    currency={row.amount.currency}
                    locale={locale}
                    variant="subheading"
                  />
                ) : null}
              </Row>
            ))}
            {request.moreRows ? (
              <Text variant="caption" tone="muted">
                {request.moreRows}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* The last word before the doors. A callout rather than another
            paragraph, because by this point in a warning a fourth line of grey
            body text is a line nobody reads. */}
        {request.note ? (
          <Callout tone={tone === 'danger' ? 'negative' : 'info'}>{request.note}</Callout>
        ) : null}
      </ScrollView>

      {tiles.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing.md, marginTop: theme.spacing.lg }}>
          {tiles.map((action) => (
            <DialogTile
              key={action.id}
              action={action}
              disabled={busy}
              onPress={() => onChoose(action.id)}
            />
          ))}
        </View>
      ) : null}

      <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
        {doors.map((action) => (
          <Button
            key={action.id}
            label={action.label}
            disabled={busy}
            accessibilityState={{ disabled: busy, busy: busy && action.id === DIALOG_CONFIRM }}
            variant={variantFor(action, centred)}
            icon={
              busy && action.id === DIALOG_CONFIRM ? (
                <ActivityIndicator
                  color={action.tone === 'danger' ? theme.color.onBrand : theme.color.brand}
                />
              ) : action.icon ? (
                <Ionicons
                  name={action.icon as keyof typeof Ionicons.glyphMap}
                  size={iconSize.md}
                  // The glyph belongs to its row, so it takes the row's colour:
                  // red on the one that takes something away, brand on a peer.
                  // A single neutral grey across all three would make the
                  // destructive row look like the others until you read it.
                  color={
                    action.tone === 'dangerQuiet'
                      ? theme.color.negative
                      : centred && variantFor(action, true) === 'brand'
                        ? theme.color.onBrand
                        : theme.color.brand
                  }
                />
              ) : undefined
            }
            fullWidth
            style={
              action.tone === 'outline'
                ? { borderWidth: 1, borderColor: theme.color.border }
                : undefined
            }
            onPress={() => onChoose(action.id)}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * Draws one request, on whichever surface its shape asks for.
 *
 * Each surface remembers the last request it drew, and keeps drawing it after
 * `request` has gone. That is what lets a dialog play its exit: `Sheet` and
 * `Popup` both hold themselves mounted through the close, and content that
 * vanished on the same frame would leave an empty card sliding away.
 *
 * They remember *separately*, and that is the interesting part. Choosing
 * "Delete" from an action sheet immediately asks for a confirmation, so a sheet
 * is sliding down while a centred card is fading in — and with one shared
 * memory the departing sheet would spend its last frames wearing the incoming
 * dialog's words. Two memories mean each surface leaves saying what it said.
 *
 * Both route their `onClose` — the scrim tap and, through `Modal`'s
 * `onRequestClose`, Android's back gesture — to the same dismissal. That is the
 * one thing `Alert.alert` gave away for free, and the one a hand-rolled overlay
 * usually forgets.
 */
export function AppDialog({
  slot,
  visible,
  onChoose,
  onClosed,
}: {
  slot: DialogSlot | null;
  visible: boolean;
  /** Answers the dialog with the id it was drawn for, never "whatever is up". */
  onChoose: (id: number, choice: DialogChoice) => void;
  /** A surface has played its exit and its Modal has left the screen. */
  onClosed?: () => void;
}): React.JSX.Element | null {
  const { t } = useStrings();
  const { height: screenHeight } = useWindowDimensions();
  const [sheetSlot, setSheetSlot] = useState<DialogSlot | null>(null);
  const [popupSlot, setPopupSlot] = useState<DialogSlot | null>(null);

  // A state adjustment in render, the shape `Overlay`'s own mount latch uses:
  // the surface has to be showing the new request on the frame it arrives, and
  // an effect would draw the previous one once more first.
  const presentation = slot === null ? null : presentationFor(slot.request);
  if (visible && slot !== null) {
    if (presentation === 'sheet' && slot !== sheetSlot) setSheetSlot(slot);
    if (presentation === 'popup' && slot !== popupSlot) setPopupSlot(slot);
  }

  if (sheetSlot === null && popupSlot === null) return null;

  /**
   * The scrim's spoken label names the way out this dialog actually offers, so
   * a screen reader hears "Cancel", or "Not now", rather than a generic
   * "Close". A notice has one door and it *is* the way out, so it carries the
   * cancel id for exactly this reason.
   */
  const labelFor = (shown: DialogRequest): string =>
    shown.actions.find((action) => action.id === DIALOG_CANCEL)?.label ?? t.common.close;

  /**
   * A surface answers for the dialog *it is drawing*, not for whatever the
   * queue has promoted since.
   *
   * Two fast taps on the scrim used to dismiss two different questions: the
   * first answered the dialog on screen, the queue promoted the next one behind
   * an unchanged Modal, and the second tap — through a closure rebuilt with the
   * new id — declined a question nobody had read. Binding the id to the drawn
   * slot makes the second tap a stale answer, which the hub already ignores.
   */
  const surface = (shown: DialogSlot, on: DialogPresentation) => ({
    dismiss: (): void => onChoose(shown.id, null),
    content: (
      <DialogContent
        request={shown.request}
        busy={shown.busy ?? false}
        bodyMax={Math.round(screenHeight * BODY_FRACTION[on])}
        onChoose={(choice) => onChoose(shown.id, choice)}
      />
    ),
  });

  const sheet = sheetSlot === null ? null : surface(sheetSlot, 'sheet');
  const popup = popupSlot === null ? null : surface(popupSlot, 'popup');

  return (
    <>
      {sheetSlot !== null && sheet !== null ? (
        <Sheet
          visible={visible && presentation === 'sheet'}
          onClose={sheet.dismiss}
          onClosed={onClosed}
          closeLabel={labelFor(sheetSlot.request)}
          // Never taller than the window can hold with room to see what is
          // behind it — a sheet that reaches the status bar reads as a screen,
          // and this is a question about the screen underneath.
          style={{ maxHeight: Math.round(screenHeight * SURFACE_FRACTION.sheet) }}
        >
          {sheet.content}
        </Sheet>
      ) : null}
      {popupSlot !== null && popup !== null ? (
        <Popup
          visible={visible && presentation === 'popup'}
          onClose={popup.dismiss}
          onClosed={onClosed}
          closeLabel={labelFor(popupSlot.request)}
          style={{ maxHeight: Math.round(screenHeight * SURFACE_FRACTION.popup) }}
        >
          {popup.content}
        </Popup>
      ) : null}
    </>
  );
}
