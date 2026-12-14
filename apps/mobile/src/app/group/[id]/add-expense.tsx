import { withScenicGroup } from '@/components/ScenicScope';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RowTile, SaveMomentButton, useSaveMoment } from '@/components/standard';
import { StatusScrollView } from '@/components/standard/StatusScrollView';
import { withScanCredits } from '@/lib/scanCredits';
import { quietAdsFor } from '@/lib/adSensitiveMoment';
import { afterGroupExpense, startAdSession, prewarmExpenseAd } from '@/lib/adGates';
import { requestFirstExpensePushPrompt } from '@/lib/pushPromptStore';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@/components/standard/DatePicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated from 'react-native-reanimated';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import {
  currencySymbol,
  deterministicId,
  Frequency,
  format,
  formatMinorInput,
  guessCategory,
  money,
  isPoolGroup,
  MutationKind,
  rebalancePayers,
  headOf,
  unitsSplitParams,
  unitsFromSnapshot,
  subEventsForTemplate,
  validatePayers,
  isAmountWithinLimit,
  type CategoryMeta,
  type CurrencyCode,
  type ExpenseLocation,
  type FxRecord,
  type MemberId,
  type PaymentMethod,
  type SplitParams,
  type UnitsParams,
  fallbackCurrency,
} from '@waves/core';
import {
  AmountField,
  Button,
  Callout,
  Card,
  ChipRow,
  directionalIcon,
  iconSize,
  MoneyText,
  Row,
  Screen,
  Text,
  Toggle,
  useScreenClearance,
  useTheme,
} from '@waves/ui';

import { CategoryRow, CategorySheet } from '@/components/Category';
import { ExpenseReceipts } from '@/components/ExpenseReceipts';
import { TagEditorSheet } from '@/components/TagEditorSheet';
import { PaymentMethodRow, PaymentMethodSheet } from '@/components/PaymentMethodPicker';
import { PayersEditor } from '@/components/expense/PayersEditor';
import { PayeeSheet } from '@/components/expense/PayeeSheet';
import { LocationField } from '@/components/LocationField';
import { GROUP_REPEAT_HIDDEN } from '@/lib/groupRepeat';
import { captureLocationIfGranted, locationUnchanged, reverseGeocode } from '@/lib/location';
import { friendlyError } from '@/lib/errors';
import { useRewardedAdOffer } from '@/lib/useRewardedAdOffer';
import { isScanQuotaMessage } from '@/lib/rewardedAdsPure';
import { showsDepositRow, showsSubEventRow, showsVendorTools } from '@/lib/eventOrganizer';
import { receiptProblemText } from '@/lib/problemText';
import { CurrencyRate } from '@/components/CurrencyRate';
import { DescriptionField } from '@/components/expense/DescriptionField';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { ExpenseBanner } from '@/components/expense/ExpenseBanner';
import { DetailRow, DetailRows } from '@/components/DetailRows';
import {
  canAddReceipt,
  expenseReceiptPath,
  expenseReceiptUrl,
  scanReceipt,
  scanReceiptText,
  uploadExpenseReceipt,
} from '@/data/api';
import { router } from '@/lib/navigation';
import {
  AddExpenseMicButton,
  AddExpenseCalmHeader,
  AddExpenseMoreToggle,
  AddExpenseActionButton,
  AmountFrame,
  CategoryChipCalm,
} from '@/components/calmScreens/AddExpenseCalm';
import { useCalmPageColor, useSerifFamily } from '@/components/calmScreens/CalmKit';
import { useCalmScreens } from '@/lib/calmScreens';
import { routeAmount } from '@/lib/routeAmount';
import { receiptCapStatus, receiptTapAction } from '@/lib/receiptCapGate';
import { shareDecodeMode } from '@/lib/sharedReceipt';
import { useEntitlement } from '@/lib/useEntitlement';
import { tripRateFor } from '@/lib/tripRates';
import { activeMemberId, canRewrite, shouldPinOnSave } from '@/lib/fxAutoRate';
import { NotUploaderError, StorageCapError } from '@/lib/storage';
import {
  useDeletePersonalRecord,
  usePersonalRecords,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { canOfferOnlyMe, onlyMeRecord } from '@/lib/onlyMePure';
import { DayStepper, RepeatSheet } from '@/components/RepeatPicker';
import { useCreateGroupRecurring } from '@/data/groupRecurring';
import { frequencyLabel } from '@/lib/frequencyLabel';
import { reportHandled } from '@/lib/observability';
import { useAssignCapture, useGroup, useGroupFxRates, useSetGroupFxRate } from '@/data/hooks';
import {
  activeMembers,
  displayName,
  getYouLabel,
  groupLabel,
  hasLeft,
  isViewer,
} from '@/data/types';
import { GroupNotFound } from '@/components/GroupNotFound';
import { fill, plural, useStrings } from '@/i18n';
import { isQueuedOffline, saveToastText } from '@/lib/saveToast';
import { useToast } from '@/lib/toast';
import { lastPaymentFor, noteLastPayment } from '@/lib/captureDefaults';
import { noteTypedExpense } from '@/lib/widgetIntro';
import { typedDuplicate } from '@/lib/typedDuplicate';
import { settleEntering } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useAuth, useViewerId } from '@/lib/auth';
import { useGuestGuard } from '@/lib/guestGuard';
import { handoverKey } from '@/lib/handover';
import { resolveDraftCurrency, resolveDraftFx, shouldRestoreDraft } from '@/lib/expenseDraft';
import {
  dateFrom,
  isoDate,
  afterDateDialog,
  afterTimeDialog,
  mergeDateAndTime,
  moveTimeToDay,
  pickerTime,
  showDate,
  showTime,
} from '@/lib/expenseDay';
import { timeOfDay } from '@/lib/timeline';
import {
  expenseDateFor,
  planCollapseToOne,
  planEvenly,
  planToggle,
  planTypedAmount,
  amountInCurrency,
  todayIso,
  type PayerPlan,
} from '@/lib/expenseForm';
import { captureReceipt, pickReceiptImage, type PickedImage } from '@/lib/image';
import { recogniseReceipt } from '@/lib/ocr';
import { capturePaymentMethod } from '@/lib/captureAssign';
import { matchMemberNames, stripMemberNames } from '@/lib/voiceExpense';
import { fillEntries, SplitKind, type SplitEntries } from '@/lib/split';
import { hasFamilies } from '@/lib/families';
import { useFlagEnabled } from '@/lib/flags';
import {
  agentHandoffCategory,
  agentHandoffDate,
  decodeAgentSplitParams,
} from '@/lib/voiceAgentHandoff';
import {
  checkParticipants,
  editStateFromVersion,
  expenseWritePayload,
  lineAmountFor,
  payerIssueFor,
  previewShares,
  splitIssueFor,
  splitParamsFor,
  withBalanceCleared,
} from '@/lib/expenseEdit';
import { lastSplitSeed } from '@/lib/lastSplit';
import { SplitKindSegments, SplitParticipants } from '@/components/expense/SplitEditor';
import { clearDraft, syncEngine, useDraft, useRestoredDraft, useSync } from '@/sync';
import {
  discardHeldReceipts,
  enqueueReceipt,
  flushReceiptQueue,
  releaseHeldReceipts,
} from '@/lib/receiptQueue';
import { useDialog } from '@/lib/dialog';
import { moveAfterSave, rememberMove } from '@/lib/personalHandoff';
import { dropHandedReceipt, peekHandedReceipt } from '@/lib/receiptHandoff';

/** Shared empty set — a new one per render would defeat every memo below it. */
const EMPTY_LOCKS: ReadonlySet<MemberId> = new Set();

/**
 * The width of one "paid by" tile.
 *
 * Fixed on purpose: the lane must be the same shape in a group of Hethus as in
 * a group of Lokesh Rangasamys. Just wide enough to clear the 44pt avatar it
 * holds and give a long name somewhere to put its ellipsis — 76 left so much
 * slack around each avatar that four people read as four separated islands
 * rather than one row of faces.
 */
const PAYER_TILE_WIDTH = 60;

/**
 * The press area around this form's small text links — "Split by item", "Paid
 * by several", "Split evenly".
 *
 * They are drawn in `micro`, which is 15 points of line: a symmetric slop of 8
 * left them a ~31pt target, well under the 44 both platforms ask for, and
 * they sit on crowded rows where a miss lands on something else. The vertical
 * slop is the half that matters, so it is the half that grows; widening the
 * sides as well would only steal presses from the control next to them. Slop
 * rather than padding because these links share a line with a heading — padding
 * would push the heading's baseline around.
 */
const LINK_HIT_SLOP = { top: 15, bottom: 15, left: 8, right: 8 } as const;

/** Who paid what, in minor units. */
type PayerMap = ReadonlyMap<MemberId, bigint>;

interface ExpenseDraft {
  amount: string;
  description: string;
  splitKind: SplitKind;
  /** A saved by-family bill's own composition, while the edit has not touched the split. */
  savedUnits?: UnitsParams | null;
  /** Equal between people or between families. Absent on drafts from before families. */
  splitBy?: 'people' | 'families';
  familyBySize?: boolean;
  /**
   * Who paid, before a bill could be paid by several people. Drafts written by
   * an older build still carry it and nothing else, so it is read as a
   * single-payer `payers` map rather than dropped.
   */
  payer?: MemberId | null;
  /** Who paid what, in minor units as decimal strings. */
  payers?: Record<string, string>;
  /** The payers whose figure was typed rather than derived (see rebalancePayers). */
  lockedPayers?: string[];
  /**
   * The currency this expense was paid in, when it differs from the group's.
   * Optional: drafts written before this field existed omit it, which is not
   * the same as an explicit null — see resolveDraftCurrency.
   */
  currency?: string | null;
  /** The stored conversion rate for a foreign-currency expense (ADR-003). */
  fx?: FxRecord | null;
  participants: MemberId[];
  /** Kept apart, because a weight of 1 is not one percent — nor is either of
   *  them ₹1. Optional: drafts written before the exact split existed have no
   *  `exacts`, which reads as an empty set of fields, not as a lost one. */
  weights: SplitEntries;
  percents: SplitEntries;
  exacts?: SplitEntries;
  category: string | null;
  /** The custom tag's display, when `category` is a custom tag (extends TDR §8). */
  categoryMeta: CategoryMeta | null;
  /** Whether the category above was chosen, rather than guessed. */
  categoryChosen: boolean;
  /** Where the spend happened (A43), when the person attached one. */
  location?: ExpenseLocation | null;
  /** "Paid to". Optional: a draft from an older build has none. */
  payee?: string | null;
  /** "Work expense (to claim)". Optional: a draft from an older build has none. */
  reimbursable?: boolean;
  /** The saved version an edit's draft was typed over. Absent on a new expense's draft. */
  baseVersionId?: string;
  /** How it was paid, the picked day and time, the sub-event, deposit and repeat. Older drafts omit them. */
  paymentMethod?: PaymentMethod;
  pickedDate?: string | null;
  pickedTime?: string | null;
  subEventId?: string | null;
  isDeposit?: boolean;
  balanceDueMinor?: string | null;
  balanceDueDate?: string | null;
  repeat?: GroupRepeat | null;
}

/**
 * The travel shortcuts a trip group is offered, in the order they are shown.
 *
 * `none` is not one of them: it is the state of the row before any has been
 * applied, which a strip that always has exactly one chip lit has no other way
 * to say. Nothing is stored under it and it is never an option to tap.
 */

/**
 * A custom tag's display arrives from the capture hand-off as a JSON route
 * param. Anything that does not parse to a proper {label, icon, tint} is simply
 * no meta — the expense falls back to a built-in rather than crashing the form.
 */
function parseCategoryMetaParam(value: string | undefined): CategoryMeta | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<CategoryMeta>;
    if (parsed && typeof parsed.label === 'string' && typeof parsed.icon === 'string') {
      return {
        label: parsed.label,
        icon: parsed.icon,
        tint: (parsed.tint as CategoryMeta['tint']) ?? 'sky',
      };
    }
  } catch {
    // fall through
  }
  return null;
}

/**
 * A capture's location arrives as a JSON route param (A43), the same handoff
 * `categoryMeta` uses. A malformed or out-of-range value is simply no location —
 * a prefill is never worth a crash — so the point is validated to Earth's ranges
 * exactly as the server does before it seeds the form.
 */
function parseLocationParam(value: string | undefined): ExpenseLocation | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ExpenseLocation>;
    const lat = typeof parsed?.lat === 'number' ? parsed.lat : NaN;
    const lng = typeof parsed?.lng === 'number' ? parsed.lng : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    const name = typeof parsed.name === 'string' ? parsed.name : null;
    return { lat, lng, name };
  } catch {
    return null;
  }
}

/**
 * Let go of the receipts held for a newly saved expense, and send them.
 *
 * After the ledger push rather than beside it: the attach RPC needs the expense
 * row, and a receipt that raced ahead of it would fail and sit out a retry
 * backoff. Never awaited by the screen — the queue owns them from here, and it
 * keeps trying on launch, foreground and reconnect if this cannot finish.
 */
async function sendHeldReceipts(expenseId: string): Promise<void> {
  try {
    if ((await releaseHeldReceipts(expenseId)) === 0) return;
    await syncEngine.flush();
    const sent = await flushReceiptQueue();
    if (sent.uploadedExpenseIds.length > 0) await syncEngine.flush();
  } catch {
    // Best-effort; the queue retries on its own.
  }
}

/** What the Repeat row holds; `null` is a one-off. */
interface GroupRepeat {
  readonly frequency: Frequency;
  readonly interval: number;
  readonly secondDay: number;
}

const NEW_GROUP_REPEAT: GroupRepeat = { frequency: Frequency.Monthly, interval: 2, secondDay: 15 };

function AddExpenseScreen() {
  useEffect(() => {
    startAdSession();
  }, []);
  const theme = useTheme();
  // The room the pinned action bar leaves under Save for the system navigation
  // bar. Read here rather than in the bar's style so the whole screen agrees on
  // one number, and so the hook is not buried in a `return`.
  const clearance = useScreenClearance(theme.spacing.md);
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const { t, locale } = useStrings();
  // Calm frame for assigned testers; the rows under "More options" fold in place there.
  const calm = useCalmScreens();
  const page = useCalmPageColor();
  const serif = useSerifFamily();
  // Calm: an equal split says so in a line; "Change split" brings the kinds back in place.
  const [changeSplit, setChangeSplit] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { confirm } = useDialog();
  // The capture params are the inbox handoff (A34): assigning a capture opens
  // this form prefilled and carries the capture id so a successful save can
  // close it. Absent for every ordinary add or edit, which behave unchanged.
  const {
    id,
    expenseId,
    duplicateOf,
    captureId,
    voice,
    people: voicePeople,
    payer: handedPayer,
    split: handedSplit,
    proposal,
    amount: captureAmount,
    description: captureDescription,
    category: captureCategory,
    categoryMeta: captureCategoryMeta,
    location: captureLocation,
    paymentMethod: capturePayment,
    expenseDate: captureExpenseDate,
    focus,
    currency: handedCurrency,
    quick,
    receipt: handedReceiptKey,
    shared,
    subEventId: handedSubEventId,
    settlesExpenseId,
    deposit,
    with: withMember,
    movePersonal,
  } = useLocalSearchParams<{
    id: string;
    expenseId?: string;
    /** An expense to copy into a new one (long-press, Duplicate): its split, payers and details, today's date. */
    duplicateOf?: string;
    /** A personal entry this expense replaces (split / move to trip): deleted
     *  only once the save below succeeded, never before (decision D7). */
    movePersonal?: string;
    captureId?: string;
    /** '1' when opened from the voice quick-add — seeds amount/description like a capture. */
    voice?: string;
    /** The raw spoken sentence, for matching names to members on a voice hand-off. */
    people?: string;
    /** An AI-proposed expense's payer (member id), when "Edit" opened this form. */
    payer?: string;
    /** And its split, JSON {mode, shares} — see `lib/voiceAgentHandoff`. */
    split?: string;
    /** '1' when the hand-off is an AI proposal ("Edit" on an agent card): every
     *  value it carries is decided, so none of them follows the description. */
    proposal?: string;
    amount?: string;
    description?: string;
    category?: string;
    /** A custom tag's {label,icon,tint} snapshot, JSON-encoded, when a capture
     *  tagged with one is being assigned (extends TDR §8). */
    categoryMeta?: string;
    /** The capture's {lat,lng,name} place, JSON-encoded, carried onto the
     *  assigned expense (A43). Absent when the capture had no location. */
    location?: string;
    /** How the capture says it was paid, so assigning keeps it. Absent when the
     *  draft never named one, and on a voice hand-off. */
    paymentMethod?: string;
    expenseDate?: string;
    /** 'amount' when the editor was opened by tapping the total on the expense
     *  screen — the amount field takes focus and raises the keyboard on arrival.
     *  'payers' from the Paid by sheet's "Several people paid": the form opens
     *  in several-payer mode, scrolled to who paid. */
    focus?: string;
    /** The currency already chosen elsewhere — the quick sheet hands one over
     *  when it is not the group's own, which is exactly the case it cannot
     *  save and this form can (it has the rate card). Without this the choice
     *  would be silently dropped on the way in and typed twice. */
    currency?: string;
    /** '1' when the quick sheet handed this over. It seeds the amount the same
     *  way a capture or a voice hand-off does — arriving here from that sheet
     *  is an explicit choice to carry on with what was typed, and without a
     *  marker the amount is read as a stale draft and dropped. */
    quick?: string;
    /** Quick expense "Advanced": the key of a photo it parked (`lib/receiptHandoff`). */
    receipt?: string;
    /** '1' when the photo came from the system share sheet: Pro reads it on arrival. */
    shared?: string;
    /** Event "Pay balance" (Vendors tab): the sub-event the vendor was tagged with. */
    subEventId?: string;
    /** Event "Pay balance": the vendor advance this payment settles. Once this
     *  expense is saved, that advance's balance is cleared (a second write of
     *  the original expense, balance 0), so the vendor shows as paid off. */
    settlesExpenseId?: string;
    /** "1" opens a new expense with Vendor deposit on (Vendors tab "Add vendor"). */
    deposit?: string;
    /** A member id: the person page's "Add expense" opens the split as just you and them. */
    with?: string;
  }>();
  const groupId = id ?? '';

  // Identity for "which member am I", from the session rather than the profile:
  // the session is on the device at launch, the profile is a fetch that lands
  // later, and in the gap `profile?.id` is undefined — which `isViewer` refuses
  // to match, but only if it is given the right thing to compare. See
  // `lib/auth.useViewerId`.
  const viewerId = useViewerId();
  const { profile: accountProfile } = useAuth();
  useEffect(() => {
    if (viewerId && !movePersonal) void prewarmExpenseAd(viewerId);
  }, [viewerId, movePersonal]);

  const { group, members, everyone: everyoneEver, expenses } = useGroup(groupId);
  // A Company group has no splits: any way into this screen (a stale link, the
  // quick-add picker) lands on the company entry form instead.
  const isCompanyGroup = group.data?.type === 'company';
  useEffect(() => {
    if (isCompanyGroup) router.replace(`/group/${groupId}/company-entry`);
  }, [isCompanyGroup, groupId]);
  const groupFxRates = useGroupFxRates(groupId);
  const setGroupFxRate = useSetGroupFxRate(groupId);
  const { mutate, status: syncStatus } = useSync();
  const toast = useToast();
  const personalRecords = usePersonalRecords();
  const removePersonal = useDeletePersonalRecord();
  const upsertPersonal = useUpsertPersonalRecord();
  const [onlyMe, setOnlyMe] = useState(false);
  const assignCapture = useAssignCapture();
  const guard = useGuestGuard();

  const editing = expenses.rows.find((expense) => expense.id === expenseId);
  const duplicating =
    duplicateOf && !expenseId
      ? expenses.rows.find((expense) => expense.id === duplicateOf && !expense.deleted_at)
      : undefined;
  // Not for an edit, a capture or a move from Personal: those already belong somewhere.
  const onlyMeOffered =
    canOfferOnlyMe({ groupType: group.data?.type, editing: Boolean(expenseId) }) &&
    !captureId &&
    !movePersonal;
  const saveOnlyMe = onlyMe;
  // Share it: a new expense in a pooled household is not split unless asked
  // ("Split this one"). The sync layer turns the default into the pool split.
  const poolDefault = isPoolGroup(group.data) && !expenseId;
  const [splitThis, setSplitThis] = useState(false);

  // The id is chosen here, not by the server. It seeds the remainder rotation
  // (ADR-009), so previewing with one id and writing with another would put the
  // extra paisa on a different person and the server would rightly reject the
  // write as a SHARE_MISMATCH. It is also what lets this expense be created
  // with no network at all (ADR-005).
  const [newExpenseId] = useState(() => randomUUID());
  const targetExpenseId = expenseId ?? newExpenseId;

  // Receipts added while the expense is still new are parked under its id but
  // held (`ExpenseReceipts` in draft mode). Saving lets them go; leaving
  // without saving drops them, so an abandoned add leaves no photographs
  // behind. `saved` is a ref because the cleanup below runs after the last
  // render has gone.
  //
  // Saved is decided on the way out, not only at the save: a save whose kept
  // bill then fails to upload leaves the person on this screen, and a picture
  // added after that is held again. Released on leaving, it goes with the
  // expense it now belongs to; discarded, it would be a bill somebody watched
  // themselves attach.
  const saved = useRef(false);
  useEffect(
    () => () => {
      if (expenseId) return;
      void (saved.current ? sendHeldReceipts(newExpenseId) : discardHeldReceipts(newExpenseId));
    },
    [expenseId, newExpenseId],
  );

  // ADR-005: a crash mid-entry must not cost the user their typing.
  // A duplicate in progress never shares the ordinary new bill's draft.
  const draftKey = `expense:${groupId}:${expenseId ?? (duplicateOf ? `dup-${duplicateOf}` : 'new')}`;
  const restored = useRestoredDraft<ExpenseDraft>(draftKey);

  const [amount, setAmount] = useState<bigint>(0n);
  const [description, setDescription] = useState('');
  const [splitKind, setSplitKind] = useState<SplitKind>(SplitKind.Equal);
  // Family splits start with one share per family; an edit reopens as saved.
  const [familyBySize, setFamilyBySize] = useState(false);
  const [payerFamily, setPayerFamily] = useState<string | null>(null);
  const [splitBy, setSplitBy] = useState<'people' | 'families'>('families');
  // A saved by-family bill keeps its own composition until the split or the
  // people are changed on purpose; a description edit never re-divides it.
  const [savedUnits, setSavedUnits] = useState<UnitsParams | null>(null);
  /**
   * Who put the money in, and how much each of them put in (minor units).
   *
   * A map rather than one id, because "she got the taxi, I got the tickets" is
   * one dinner, not two. Almost every bill has a single entry here and the form
   * behaves exactly as it always did; the moment a second person is tapped, the
   * amounts appear and have to add up to the total — the same rule the SQL
   * trigger and both edge functions enforce (`PAYER_MISMATCH`).
   */
  const [payers, setPayers] = useState<PayerMap>(new Map());
  /** Payers whose figure a person typed. Everyone else absorbs what is left. */
  const [lockedPayers, setLockedPayers] = useState<ReadonlySet<MemberId>>(EMPTY_LOCKS);
  /** What is in each payer's field, so a half-typed "12." survives a render. */
  const [paidText, setPaidText] = useState<Record<MemberId, string>>({});
  /** The `amount:currency` the payer figures were last derived for. */
  const [payersFor, setPayersFor] = useState<string | null>(null);
  /**
   * Whether the payer row is asking about one person or several.
   *
   * It matters because the two need opposite gestures. With one payer a tap has
   * to *replace* — "actually she paid" is the single most common correction on
   * this form and it was one tap before this feature existed, so it stays one
   * tap. With several, a tap has to *add*, or you could never build the list.
   * A control cannot be both, so the mode is explicit and the row says which it
   * is in. A bill that already has several payers is in 'many' whatever the
   * flag says — reopening it must not offer to silently drop one.
   */
  const [payerMode, setPayerMode] = useState<'one' | 'many'>('one');
  // Arrived from "Several people paid": switch to several payers once the form
  // is seeded (seeding sets the payers, so switching earlier would be undone),
  // then bring the who-paid card into view on its first layout.
  const [payersFocusApplied, setPayersFocusApplied] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrolledToPayers = useRef(false);
  const scrolledToSplit = useRef(false);
  // How it was paid — a free-text tag on the expense. Defaults to cash; the
  // picker offers UPI only where the region settles over it.
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  // Once one is picked or seeded (an edit, a draft, a capture), the remembered
  // default must not move it.
  const [paymentSettled, setPaymentSettled] = useState(false);
  const saveMoment = useSaveMoment();
  const reduceMotion = useReducedMotion();
  // The id of a possible duplicate the person has said "add anyway" to.
  const [dupAnyway, setDupAnyway] = useState<string | null>(null);
  // A new expense opens on how this space was last paid, not always on cash.
  const paySpace = saveOnlyMe ? 'personal' : groupId;
  useEffect(() => {
    if (expenseId || !viewerId) return;
    let live = true;
    void lastPaymentFor(viewerId, paySpace).then((last) => {
      if (live && last && !paymentSettled) setPaymentMethod(last);
    });
    return () => {
      live = false;
    };
  }, [expenseId, paySpace, paymentSettled, viewerId]);
  // The day the expense is filed under. It opens on the answer `expenseDateFor`
  // has always computed — a capture's own day, a saved expense's own day, or
  // today for a new one — and, now that there is a picker, the person can move
  // it. `null` means "nobody has touched it", which is what keeps an edit from
  // re-filing an expense it did not mean to move.
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [editingDate, setEditingDate] = useState(false);
  // The time of day, the same way: `null` is untouched, so an edit keeps the
  // time it has and a new bill keeps none (the timeline then shows the save
  // time when that was the bill's own day).
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [participants, setParticipants] = useState<MemberId[]>([]);
  // What was typed into each member's field, as text. Two maps, not one: the
  // same person is "2 shares" and "40%", and switching between the two must not
  // reinterpret one number as the other.
  const [weights, setWeights] = useState<SplitEntries>({});
  const [percents, setPercents] = useState<SplitEntries>({});
  // The exact split's fields: money as typed, one line per person. Kept apart
  // from the two weighted maps for the same reason those are kept apart from
  // each other — 1 is not one percent, and neither of them is ₹1.
  const [exacts, setExacts] = useState<SplitEntries>({});
  // Guessed from the description until somebody picks one themselves, at which
  // point the guess must stop moving it — see `categoryChosen`.
  // A built-in id or a custom tag's id; `categoryMeta` carries a custom tag's
  // display so it rides onto the expense for every member (extends TDR §8).
  const [category, setCategory] = useState<string | null>(null);
  const [categoryMeta, setCategoryMeta] = useState<CategoryMeta | null>(null);
  const [categoryChosen, setCategoryChosen] = useState(false);
  // "Repeat" (a flat's monthly rent): null is a one-off. Only offered when adding,
  // never when editing an expense that already exists; the rule it makes starts at
  // the occurrence after this one, since this one is being saved right now.
  const [repeat, setRepeat] = useState<GroupRepeat | null>(null);
  const [pickingRepeat, setPickingRepeat] = useState(false);
  const createRecurring = useCreateGroupRecurring(groupId);
  // The create-tag sheet, opened from the category sheet's "＋ New tag" row.
  const [editingTag, setEditingTag] = useState(false);
  // The two "more details" rows open their options in sheets, and those sheets
  // are rendered at the screen root rather than beside their rows: the sheet is
  // absolutely positioned against its nearest positioned ancestor, and a row
  // inside the scroll view would anchor it to the scrolled content instead of
  // the screen. The same reason the currency sheet lives down there.
  const [pickingCategory, setPickingCategory] = useState(false);
  const [pickingPayment, setPickingPayment] = useState(false);
  /**
   * "Paid to": who outside the group the money went to (the landlord, the car
   * rental). Any group type, not only an Event; never part of the split.
   */
  const [payee, setPayee] = useState<string | null>(null);
  const [pickingPayee, setPickingPayee] = useState(false);
  /** "Work expense (to claim)": a tag on the expense, never part of the split. */
  const [reimbursable, setReimbursable] = useState(false);
  /**
   * Names to bias the recogniser towards. "You" and "Someone" are placeholders
   * this screen prints, not things anybody says out loud, so they would only
   * teach it to hear the wrong word.
   */
  const nameHints = useMemo(
    () =>
      (members.data ?? [])
        .map((member) => displayName(member, viewerId))
        .filter((name) => name !== getYouLabel() && name !== t.misc.someone),
    [members.data, viewerId, t.misc.someone],
  );
  /** Every payee on this group's live expenses, newest first, for suggestions. */
  const usedPayees = useMemo(
    () =>
      expenses.rows
        .filter((row) => !row.deleted_at)
        .map((row) => row.currentVersion?.payee ?? null),
    [expenses.rows],
  );

  // Seeded from the hand-off when one came with a currency, so a foreign amount
  // chosen in the quick sheet arrives here already foreign — which is the whole
  // reason that sheet sent the person over: this form has the rate card.
  const [expenseCurrency, setExpenseCurrency] = useState<string | null>(
    handedCurrency && handedCurrency.length === 3 ? handedCurrency.toUpperCase() : null,
  );
  const [fx, setFx] = useState<FxRecord | null>(null);
  // The currency is chosen from the header pill's sheet, the same shortlist the
  // capture screen offers. Picking one clears any rate typed for the old
  // currency, exactly as the old in-card chips did (see CurrencyRate.choose).
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A vendor deposit saved with no vendor name gets one gentle prompt; the next
  // tap ("Save without name") saves anyway.
  const [namePrompted, setNamePrompted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  /** Set once a scan has read line items, so the offer to itemize is real. */
  const [scannedItems, setScannedItems] = useState(0);
  // The kept bill for this expense (E2): a URI to show as the thumbnail, and the
  // R2 storage path the viewer resolves from. Both null until a scan or attach
  // uploads one, or the seeding probe below finds one an earlier edit already
  // kept — a group receipt in R2 is group-readable, so it survives a reinstall
  // and shows on any member's device. The thumbnail URI is the local image just
  // after a capture, and the signed R2 URL once reloaded.
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  // The picked bill, held until the expense is saved. Uploading on save (not on
  // pick) means an add that is abandoned never leaves an orphaned object in R2.
  const [pendingReceipt, setPendingReceipt] = useState<PickedImage | null>(null);
  // A photo Quick expense picked before "Advanced" (parked in
  // `lib/receiptHandoff`): into this new expense's held receipts, the same place
  // a photo added here goes — shown from the device at once, sent on save,
  // discarded if the add is abandoned.
  // A shared photo (`shared=1`) is held back here: the effect below reads it
  // when the person is Pro, and attaches it otherwise.
  const sharedPhoto = useRef<PickedImage | null>(
    shared === '1' && !expenseId ? peekHandedReceipt(handedReceiptKey) : null,
  );
  useEffect(() => {
    const handed = peekHandedReceipt(handedReceiptKey);
    dropHandedReceipt(handedReceiptKey);
    if (!handed || expenseId || sharedPhoto.current) return;
    void enqueueReceipt({
      expenseId: targetExpenseId,
      groupId,
      visibility: 'group',
      sourceUri: handed.uri,
      contentType: handed.mimeType,
      held: true,
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on arrival only
  }, [handedReceiptKey]);

  // Where the spend happened (A43). Optional and opt-in: null until the person
  // taps "Add location" and grants the permission. Kept in the draft so a crash
  // mid-entry does not lose it, and seeded from the version when editing.
  const [location, setLocation] = useState<ExpenseLocation | null>(null);
  // Whether the one-shot auto-capture below has run for this screen. A ref, not
  // state: it guards the attempt to a single run without itself forcing a render
  // (and without a synchronous setState inside the effect).
  const autoLocatedRef = useRef(false);

  // Event organizer (docs/event-organizer.md): which sub-event this spend is
  // for, and whether it is a vendor deposit still owing a balance. Both are
  // optional metadata, like paymentMethod/location above — null/false until
  // the person opts in, seeded from the version when editing.
  const [subEventId, setSubEventId] = useState<string | null>(null);
  const [isDeposit, setIsDeposit] = useState(false);
  const [balanceDueMinor, setBalanceDueMinor] = useState<bigint | null>(null);
  const [balanceDueDate, setBalanceDueDate] = useState<string | null>(null);

  // The per-group receipt ceiling. A group holds a few receipts for free (the
  // number is an admin knob); past it, scanning is a paid feature. A paid group
  // has no cap. This only draws the affordance — the server enforces the same
  // rule when it records the receipt.
  const receiptCap = useQuery({
    queryKey: ['receiptCap', groupId],
    queryFn: () => canAddReceipt(groupId),
  });
  // A failed fetch must not lock a scan the server would allow: an undefined
  // answer that is no longer loading is treated as allowed, and the server is
  // the real boundary if it turns out the group was capped after all.
  const capStatus = receiptCap.isError
    ? 'allowed'
    : receiptCapStatus(receiptCap.data, receiptCap.isLoading);
  const capLocked = capStatus === 'locked';
  const { isPro, loading: tierLoading } = useEntitlement();
  // A photo shared in from another app: Pro reads it as soon as the tier and
  // the receipt cap are known (the loading state is the scan's own); anyone
  // else gets it attached to the new expense, unread. Once per arrival.
  const sharedMode = shareDecodeMode({ tierLoading, isPro, capStatus });
  useEffect(() => {
    const photo = sharedPhoto.current;
    if (!photo || sharedMode === 'wait') return;
    sharedPhoto.current = null;
    if (sharedMode === 'decode') {
      // decodePhoto is declared with the scan below; an effect runs after it exists.
      // eslint-disable-next-line react-hooks/immutability
      void decodePhoto(photo);
      return;
    }
    void enqueueReceipt({
      expenseId: targetExpenseId,
      groupId,
      visibility: 'group',
      sourceUri: photo.uri,
      contentType: photo.mimeType,
      held: true,
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the mode settles
  }, [sharedMode]);

  const queryClient = useQueryClient();
  // At the scan limit a Free person may choose to watch one reward ad; the server
  // decides who is offered it.
  const adOffer = useRewardedAdOffer();

  const myMemberId = useMemo(
    () => activeMemberId(members.data ?? [], viewerId),
    [members.data, viewerId],
  );

  // Seed the kept bill from R2 when reopening an expense that already has one
  // (E2). `expenseReceiptUrl` doubles as the existence check — it returns null
  // when nothing was ever kept, so a signed URL here both proves the receipt
  // exists and gives the thumbnail something to show. Runs once per expense.
  useEffect(() => {
    // Only an existing expense can already have a kept bill; a brand-new one's id
    // has never been uploaded to, so there is nothing to probe for.
    if (!expenseId) return;
    let active = true;
    void (async () => {
      const url = await expenseReceiptUrl(groupId, expenseId);
      if (!active || !url) return;
      setReceiptUri(url);
      setReceiptPath(expenseReceiptPath(groupId, expenseId));
    })();
    return () => {
      active = false;
    };
  }, [groupId, expenseId]);

  // Seed the form once the group has loaded: I paid, everyone splits — or the
  // current version's values when editing. Done during render (React's
  // "adjust state when the input changes" pattern) so the form never flashes
  // empty before the data arrives.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  // A new expense that opened on what was typed last time: say so, and offer to drop it.
  const [draftRestored, setDraftRestored] = useState(false);
  const [lastSplitRestored, setLastSplitRestored] = useState(false);
  /**
   * Seed the payer side as one person holding the whole bill — the state every
   * new expense starts in, and the state an older draft or a single-payer bill
   * comes back as. Written as a helper because the seeding block below reaches
   * it from four branches, and because the three pieces (who, how much, what the
   * field shows) have to move together or the form opens with a figure that does
   * not match the total.
   */
  const seedSolePayer = (memberId: MemberId | null, total: bigint): void => {
    if (!memberId) {
      setPayers(new Map());
      setLockedPayers(EMPTY_LOCKS);
      setPaidText({});
      return;
    }
    setPayers(new Map([[memberId, total]]));
    setLockedPayers(EMPTY_LOCKS);
    setPaidText({});
  };

  const seedKey =
    members.data && !restored.loading && !expenses.isLoading
      ? (editing?.currentVersion?.id ?? (duplicating ? `dup:${duplicating.id}` : `new:${groupId}`))
      : null;
  if (seedKey && seedKey !== seededFor) {
    setSeededFor(seedKey);
    // A duplicate starts from the copied bill's values, as a new expense (no draft, no id).
    const version = editing?.currentVersion ?? duplicating?.currentVersion;
    // An edit's draft is only good against the version it was typed over.
    const draft =
      restored.draft &&
      !duplicating &&
      shouldRestoreDraft(restored.draft.baseVersionId, version?.id)
        ? restored.draft
        : null;
    if ((captureId || voice || quick === '1') && !editing) {
      // Seeded from a capture (A34), the voice quick-add, or the quick expense
      // sheet: the passed amount and description fill the form ahead of any
      // stale draft, since arriving here that way is an explicit choice to turn
      // what was captured, spoken or typed into this expense.
      setAmount(routeAmount(captureAmount));
      const memberRows = activeMembers(members.data);
      // Voice may name who to split with. Match those names to members and keep
      // the payer in; anything else — a capture, or a sentence naming nobody —
      // takes the ordinary default of everyone. The names that became rows are
      // taken out of the description, which is only what was spent on.
      const named =
        voice && voicePeople
          ? matchMemberNames(
              voicePeople,
              memberRows.map((member) => ({
                id: member.id,
                name: displayName(member, viewerId),
              })),
            )
          : [];
      const chosen =
        named.length > 0
          ? myMemberId && !named.includes(myMemberId)
            ? [...named, myMemberId]
            : named
          : memberRows.map((member) => member.id);
      // An AI proposal opened with Edit carries its own payer and split; those
      // win over the defaults, against this group's real members only.
      const handed = decodeAgentSplitParams(
        handedPayer,
        handedSplit,
        memberRows.map((member) => member.id),
      );
      setParticipants(handed && handed.participants.length > 0 ? handed.participants : chosen);
      if (handed && handed.participants.length > 0) {
        setSplitKind(handed.splitKind);
        setWeights(handed.weights);
        setPercents(handed.percents);
        setExacts(
          Object.fromEntries(
            Object.entries(handed.exactMinor).map(([memberId, minor]) => [
              memberId,
              formatMinorInput(
                minor,
                (expenseCurrency ??
                  group.data?.default_currency ??
                  fallbackCurrency()) as CurrencyCode,
              ),
            ]),
          ),
        );
      }
      setDescription(
        voice
          ? stripMemberNames(
              captureDescription ?? '',
              memberRows.map((member) => ({
                id: member.id,
                name: displayName(member, viewerId),
              })),
            )
          : (captureDescription ?? ''),
      );
      // A capture tagged with a custom tag carries its display as a JSON param,
      // so the assigned expense keeps the same tag rather than dropping to a
      // built-in. A malformed param is simply no meta (a built-in).
      setCategoryMeta(parseCategoryMetaParam(captureCategoryMeta));
      if (proposal === '1') {
        // An AI proposal's category is settled on arrival (its own, or the
        // guess from its description), so retyping the description later does
        // not turn it into a different expense.
        const settled = agentHandoffCategory(
          captureCategory,
          captureDescription ?? '',
          guessCategory,
        );
        setCategory(settled.category);
        setCategoryChosen(settled.chosen);
      } else {
        setCategory(captureCategory || null);
        setCategoryChosen(Boolean(captureCategory));
      }
      // Carry the capture's place onto the expense it becomes (A43).
      setLocation(parseLocationParam(captureLocation));
      // And how the draft says it was paid, so assigning does not quietly turn a
      // card payment into cash. A voice hand-off carries none and keeps the
      // default; anything the ledger does not know falls back to it too.
      setPaymentMethod(capturePaymentMethod(capturePayment));
      if (capturePayment) setPaymentSettled(true);
      seedSolePayer(handed?.payer ?? myMemberId, routeAmount(captureAmount));
      if (handedSubEventId) setSubEventId(handedSubEventId);
    } else if (draft) {
      // A draft outranks the saved version: it is what the user was in the
      // middle of writing when the app went away.
      setAmount(routeAmount(draft.amount));
      setDescription(draft.description);
      setSplitKind(draft.splitKind);
      setSavedUnits(draft.savedUnits ?? null);
      // A draft from before families carries no choice; it was per person.
      setSplitBy(draft.splitBy ?? 'people');
      setFamilyBySize(draft.familyBySize ?? false);
      // The payer picker is on the edit form too now, so a draft's payers are a
      // change somebody was in the middle of making rather than stale values to
      // discard. `payers` is the current shape; `payer` is what an older build
      // wrote, and is read as a bill paid entirely by that one person.
      const draftAmount = routeAmount(draft.amount);
      if (draft.payers && Object.keys(draft.payers).length > 0) {
        setPayers(new Map(Object.entries(draft.payers).map(([id, v]) => [id, routeAmount(v)])));
        setLockedPayers(new Set(draft.lockedPayers ?? []));
        // `groupCurrency` is derived further down the render; the seeding block
        // runs above it, so the group's default is read straight off the row.
        const draftCurrency = draft.currency ?? group.data?.default_currency ?? fallbackCurrency();
        setPaidText(
          Object.fromEntries(
            Object.entries(draft.payers).map(([id, v]) => [
              id,
              formatMinorInput(routeAmount(v), draftCurrency as CurrencyCode),
            ]),
          ),
        );
        setPayersFor(`${draftAmount}:${draftCurrency}`);
      } else {
        seedSolePayer(draft.payer ?? version?.payers[0]?.member_id ?? myMemberId, draftAmount);
      }
      setExpenseCurrency(resolveDraftCurrency(draft.currency, version?.currency ?? null));
      setFx(resolveDraftFx(draft.fx));
      setParticipants(draft.participants);
      setWeights(draft.weights ?? {});
      setPercents(draft.percents ?? {});
      setExacts(draft.exacts ?? {});
      setCategory(draft.category ?? null);
      setCategoryMeta(draft.categoryMeta ?? null);
      setCategoryChosen(draft.categoryChosen ?? false);
      setLocation(draft.location ?? null);
      setPayee(draft.payee !== undefined ? draft.payee : (version?.payee ?? null));
      setReimbursable(draft.reimbursable ?? version?.reimbursable === true);
      if (version) {
        // The draft does not hold these, so an edit takes them from the saved
        // version; left at their defaults, Save wrote Cash and dropped a deposit.
        const seeded = editStateFromVersion(version, myMemberId);
        setPaymentMethod(seeded.paymentMethod);
        setPaymentSettled(true);
        setSubEventId(seeded.subEventId);
        setIsDeposit(seeded.isDeposit);
        setBalanceDueMinor(seeded.balanceDueMinor);
        setBalanceDueDate(seeded.balanceDueDate);
      }
      // What the draft remembers wins over the saved version or the defaults.
      if (draft.paymentMethod) {
        setPaymentMethod(draft.paymentMethod);
        setPaymentSettled(true);
      }
      if (draft.pickedDate !== undefined) setPickedDate(draft.pickedDate);
      if (draft.pickedTime !== undefined) setPickedTime(draft.pickedTime);
      if (draft.subEventId !== undefined) setSubEventId(draft.subEventId);
      if (draft.isDeposit !== undefined) {
        setIsDeposit(draft.isDeposit);
        setBalanceDueMinor(draft.balanceDueMinor ? BigInt(draft.balanceDueMinor) : null);
        setBalanceDueDate(draft.balanceDueDate ?? null);
      }
      if (draft.repeat !== undefined && !version) setRepeat(draft.repeat);
      // A form opened and left blank is not worth announcing.
      if (!version && (draftAmount > 0n || draft.description.trim() !== '')) setDraftRestored(true);
    } else if (version) {
      // The saved version as an edit starts from it — the same seeding the
      // expense screen's pop-ups use (lib/expenseEdit), so the two write the same
      // thing for the same change. It keeps the currency the bill was paid in
      // and the rate it was written at (ADR-003), every payer it records (not
      // just the first — flattening a several-payer bill on open and saving it
      // back silently rewrote who put money in), the saved place, and the split
      // figures back in the fields they were typed into.
      const seeded = editStateFromVersion(version, myMemberId);
      setAmount(seeded.amount);
      setDescription(seeded.description);
      // A saved category is a decision somebody already made. Re-guessing it on
      // open would quietly rewrite their answer.
      setCategory(seeded.category);
      setCategoryMeta(seeded.categoryMeta);
      setCategoryChosen(version.category !== null);
      setExpenseCurrency(seeded.currency);
      // A copy is a new bill on a new day: the old rate is asked for again, never reused silently.
      setFx(duplicating ? null : seeded.fx);
      // Several payers come back locked: those figures are recorded facts, so
      // they survive a change to the total rather than being quietly re-divided.
      setPayers(seeded.payers);
      setLockedPayers(seeded.payers.size > 1 ? new Set(seeded.payers.keys()) : EMPTY_LOCKS);
      setPaidText(
        Object.fromEntries(
          [...seeded.payers].map(([memberId, paid]) => [
            memberId,
            formatMinorInput(paid, seeded.currency as CurrencyCode),
          ]),
        ),
      );
      setPayersFor(`${seeded.amount}:${seeded.currency}`);
      setPaymentMethod(seeded.paymentMethod);
      setPaymentSettled(true);
      setLocation(seeded.location);
      setPayee(seeded.payee);
      setReimbursable(seeded.reimbursable);
      setSubEventId(seeded.subEventId);
      setIsDeposit(seeded.isDeposit);
      setBalanceDueMinor(seeded.balanceDueMinor);
      setBalanceDueDate(seeded.balanceDueDate);
      setParticipants(seeded.participants);
      setSplitKind(seeded.splitKind);
      if (duplicating && ['adjustment', 'itemized', 'units'].includes(version.split_type)) {
        // The form cannot rebuild these from items, and reading them as equal would change who owes
        // what (80/20 becoming 50/50): the copy keeps the saved shares, exactly.
        setSplitKind(SplitKind.Exact);
        setExacts(
          Object.fromEntries(
            version.shares.map((share) => [
              share.member_id,
              formatMinorInput(BigInt(share.amount), seeded.currency as CurrencyCode),
            ]),
          ),
        );
      }
      // A pooled household does not split a new bill unless asked; a copy of a split bill stays split.
      if (duplicating && poolDefault) setSplitThis(true);
      setSplitBy(version.split_type === 'units' ? 'families' : 'people');
      setSavedUnits(seeded.savedUnits ?? null);
      setFamilyBySize(seeded.savedUnits?.bySize ?? false);
      setWeights(seeded.weights);
      setPercents(seeded.percents);
      if (!(duplicating && ['adjustment', 'itemized', 'units'].includes(version.split_type)))
        setExacts(seeded.exacts);
    } else {
      const everyone = activeMembers(members.data).map((member) => member.id);
      // Only a real other member narrows the split; anything else keeps everyone.
      const pair =
        withMember && myMemberId && withMember !== myMemberId && everyone.includes(withMember)
          ? [myMemberId, withMember]
          : null;
      const lastSplit =
        !captureId &&
        !voice &&
        quick !== '1' &&
        !handedPayer &&
        !handedSplit &&
        !proposal &&
        !handedSubEventId &&
        !handedReceiptKey &&
        !withMember &&
        !poolDefault &&
        !draft
          ? lastSplitSeed(expenses.rows, everyone, myMemberId)
          : null;
      if (lastSplit && !pair) {
        setSplitKind(lastSplit.splitKind);
        // The seed is per person; the family default would re-read it per family.
        setSplitBy('people');
        setParticipants(lastSplit.participants);
        setWeights(lastSplit.weights);
        setPercents(lastSplit.percents);
        setExacts({});
        // Worth a line only when it differs from what a fresh bill starts as.
        setLastSplitRestored(
          lastSplit.splitKind !== SplitKind.Equal ||
            lastSplit.participants.length !== everyone.length ||
            lastSplit.payer !== myMemberId,
        );
        seedSolePayer(lastSplit.payer, 0n);
      } else {
        setParticipants(pair ?? everyone);
        seedSolePayer(myMemberId, 0n);
      }
      if (deposit === '1') setIsDeposit(true);
    }
  }

  // The guess follows the description while it is being typed, and stops the
  // moment a chip is tapped. Keyed by the text it was made from so it runs once
  // per description rather than once per render.
  const [guessedFrom, setGuessedFrom] = useState<string | null>(null);
  if (seededFor !== null && !categoryChosen && description !== guessedFrom) {
    setGuessedFrom(description);
    // Keep the current category when the text matches no bucket: guessCategory
    // returns null for unrecognised descriptions, and clearing on null would
    // wipe an earlier guess. With no guess it stays unset: nothing is filed as
    // Food that nobody chose.
    const guess = guessCategory(description, accountProfile?.country_code);
    if (guess) {
      setCategory(guess);
      // The guess is always a built-in, so it carries no custom snapshot.
      setCategoryMeta(null);
    }
  }

  // Everybody in a weighted split needs a number to start from, and the set
  // changes as people are ticked on and off. `fillEntries` returns null once
  // there is nothing left to fill, which is what stops this looping.
  const familiesOn = useFlagEnabled('group_units') && hasFamilies(group.data?.units);
  const entryIds = savedUnits
    ? Object.keys(savedUnits.units)
    : familiesOn && splitBy === 'families' && group.data?.units
      ? Object.keys(unitsSplitParams(group.data.units, participants).units)
      : participants;
  if (splitKind === SplitKind.Shares) {
    const filled = fillEntries('shares', weights, entryIds);
    if (filled) setWeights(filled);
  } else if (splitKind === SplitKind.Percent) {
    const filled = fillEntries('percent', percents, entryIds);
    if (filled) setPercents(filled);
  }

  const entries =
    splitKind === SplitKind.Shares ? weights : splitKind === SplitKind.Exact ? exacts : percents;
  const setEntry = (memberId: MemberId, text: string): void => {
    setSavedUnits(null);
    const update = (current: SplitEntries): SplitEntries => ({ ...current, [memberId]: text });
    if (splitKind === SplitKind.Shares) setWeights(update);
    else if (splitKind === SplitKind.Exact) setExacts(update);
    else setPercents(update);
  };

  // The split used to fold into a one-line summary card, opening itself when the
  // configuration was not the "I paid, split equally" default. The fold is gone:
  // the three controls (how to split, who paid, who is in) stand open under a
  // plain heading, so changing a split is the tap that changes it rather than a
  // tap to open, then a tap to change.

  // The "paid by" and "split" rows unfold the same way: closed on the common
  // case (one payer, an equal split) so the dense card reads as a handful of
  // short facts, and open on its own the moment the bill is already in the
  // less common shape — several payers, or a split that is not equal — so
  // reopening an edit never hides a configuration that is already unusual.
  const [payerSectionChoice, setPayerSectionChoice] = useState<boolean | null>(null);

  const groupCurrency = group.data?.default_currency ?? fallbackCurrency();
  // The expense keeps the currency it was paid in; the group's is only the
  // default and what a converted total would be shown in (ADR-003).
  const currency = expenseCurrency ?? groupCurrency;
  // The rate the trip has pinned for whatever this bill is in, if it has pinned
  // one (`components/TripRates`). It is a default for the rate field below and
  // nothing more — the bill can still carry its own, and whichever rate is on
  // the expense when it saves is the one it keeps (ADR-003).
  //
  /**
   * The group's pinned rate, offered on the card as one way to fill it.
   *
   * This used to be withheld from an edit. The reason was sound while it
   * lasted: a saved expense's own rate was not in the read model, so putting
   * the trip's number on the card would have re-priced a bill that was written
   * at a different one, silently, on save. Now the bill opens carrying its own
   * rate (`setFx` above), so the trip rate is what it always should have been
   * here — an offer next to the number already there, taken only if somebody
   * taps it.
   */
  const tripRate = tripRateFor(groupFxRates.data ?? [], currency, groupCurrency);

  // The rate the form fetched on its own, and the day it was asked for. Not
  // acted on here: a pin is a write to the whole group, so it waits for SAVE
  // (see `pinAfterSave`), and opening the form never causes one.
  const fetchedRate = useRef<{ record: FxRecord; forDate: string | null } | null>(null);
  const noteFetchedRate = (record: FxRecord, forDate: string | null): void => {
    fetchedRate.current = { record, forDate };
  };

  // ───────────────────────────────────────────────────────── who paid ──
  //
  // One payer is the whole of the common case and stays a single tap. The
  // moment a second person is added, the figures have to add up to the total —
  // the ledger has always allowed several payer rows, and both edge functions
  // reject a write whose rows do not sum to the amount.
  // The day this expense is filed under, picked or inherited (expenseDateFor).
  const expenseDate = expenseDateFor({
    picked: pickedDate,
    captureDate: captureId
      ? captureExpenseDate
      : proposal === '1' && !editing
        ? agentHandoffDate(captureExpenseDate)
        : null,
    savedDate: editing?.currentVersion?.expense_date,
    today: todayIso(),
  });

  // The chosen time follows the day: moving the date keeps the clock time.
  const occurredAt = moveTimeToDay(
    pickedTime ?? editing?.currentVersion?.occurred_at ?? null,
    expenseDate,
  );
  const shownTime = timeOfDay(expenseDate, editing?.created_at, occurredAt);

  // Android: the native date dialog, then (on OK) the native time dialog, each
  // opened once and imperatively so nothing re-renders into a loop. Cancel on
  // the date dialog ends it; Cancel on the time dialog keeps the date and
  // leaves the time as it was.
  const openAndroidDateTime = (): void => {
    DateTimePickerAndroid.open({
      value: dateFrom(expenseDate),
      mode: 'date',
      onChange: (event, picked) => {
        if (afterDateDialog(event.type) !== 'time' || !picked) return;
        const day = isoDate(picked);
        setPickedDate(day);
        DateTimePickerAndroid.open({
          value: pickerTime(shownTime, openedAt),
          mode: 'time',
          onChange: (timeEvent, time) => {
            if (afterTimeDialog(timeEvent.type) !== 'set' || !time) return;
            setPickedTime(mergeDateAndTime(day, time).toISOString());
          },
        });
      },
    });
  };

  // iOS: one inline date-and-time sheet; it writes both as they change.
  const applyDateTime = (event: DateTimePickerEvent, picked?: Date): void => {
    if (event.type === 'dismissed' || !picked) return;
    const day = isoDate(picked);
    setPickedDate(day);
    setPickedTime(mergeDateAndTime(day, picked).toISOString());
  };

  // Event organizer (docs/event-organizer.md): the fixed sub-event list this
  // group's template suggests — empty for a Trip/Home/Couple/Friends/Other
  // group, for an Event made before templates shipped, and for 'other'.
  // Gated on the type too: a group re-typed away from Event keeps its template,
  // and its sub-event picker must not follow.
  // The row also shows for an existing expense already tagged, so it can be
  // cleared; a NEW expense handed a sub-event in a non-Event group drops it.
  const originalSubEventId = editing?.currentVersion?.sub_event_id ?? null;
  const originalIsDeposit = editing?.currentVersion?.is_deposit === true;
  const subEventRowShown = showsSubEventRow(group.data?.type, originalSubEventId);
  const effectiveSubEventId =
    showsVendorTools(group.data?.type) || originalSubEventId ? subEventId : null;
  // A deposit flag handed in (or left on) where the row is hidden is dropped.
  const effectiveIsDeposit = isDeposit && showsDepositRow(group.data?.type, originalIsDeposit);
  const eventSubEvents = subEventRowShown ? subEventsForTemplate(group.data?.event_template) : [];
  // Collapsed like the split/payer rows beside it — closed until tapped,
  // since there is no equivalent of `manyPayers` to auto-open it on.
  const [showSubEventSection, setShowSubEventSection] = useState(false);

  const [editingBalanceDueDate, setEditingBalanceDueDate] = useState(false);
  const applyBalanceDueDate = (event: DateTimePickerEvent, picked?: Date): void => {
    if (Platform.OS === 'android') setEditingBalanceDueDate(false);
    if (event.type === 'dismissed' || !picked) return;
    setBalanceDueDate(isoDate(picked));
  };

  const payerIds = [...payers.keys()];
  // With one payer there is nothing to hold constant: that person carries the
  // whole bill by definition, so a lock left over from a moment when there were
  // two must not survive and strand the total.
  const effectiveLocks = payers.size <= 1 ? EMPTY_LOCKS : lockedPayers;
  const payerProblem = validatePayers(amount, payers);
  // A bill that already records several payers is in several-payer mode however
  // the flag was left — an edit must never offer to quietly drop one of them.
  const manyPayers = payerMode === 'many' || payers.size > 1;
  // Closed by default: the "paid by" row reads as a fact ("You") rather than a
  // control until it is tapped, or until the bill already has several payers
  // (an edit, or the several-payer link tapped earlier in this same visit).
  const showPayerSection = payerSectionChoice ?? manyPayers;
  // One line for the dense row: who is carrying the bill, in words rather than
  // avatars — "You" for the common single payer, "You +2" once several are on
  // it. The full lane of avatars (and, in several-payer mode, each one's own
  // figure) only draws once the row is tapped open.
  const payerSummary = (() => {
    if (
      payerFamily &&
      payerIds.length === 1 &&
      payerIds[0] === headOf(group.data?.units?.[payerFamily] ?? { name: '', members: [] })
    )
      return group.data?.units?.[payerFamily]?.name ?? '';
    const names = payerIds.map((memberId) => {
      const member = (members.data ?? []).find((row) => row.id === memberId);
      return member ? displayName(member, viewerId) : t.misc.someone;
    });
    if (names.length === 0) return t.misc.someone;
    if (names.length === 1) return names[0]!;
    return `${names[0]} +${names.length - 1}`;
  })();

  /** Re-derive the figures, then refresh every field except the typed ones. */
  const applyPayers = (
    selected: readonly MemberId[],
    current: PayerMap,
    locked: ReadonlySet<MemberId>,
    total: bigint,
    typed?: { readonly member: MemberId; readonly text: string },
  ): void => {
    const effective = selected.length <= 1 ? EMPTY_LOCKS : locked;
    const next = rebalancePayers({
      amount: total,
      selected,
      current,
      locked: effective,
      // The expense id, so which payer absorbs an odd paisa is stable across
      // devices and across reopening the form (ADR-009).
      seed: targetExpenseId,
    });
    setPayers(next);
    setLockedPayers(effective);
    setPayersFor(`${total}:${currency}`);
    setPaidText(() => {
      const fields: Record<MemberId, string> = {};
      for (const [member, paid] of next) {
        // A typed field keeps the characters that were typed — reformatting
        // "12." to "12.00" mid-keystroke moves the caret out from under a thumb.
        fields[member] =
          typed && typed.member === member
            ? typed.text
            : formatMinorInput(paid, currency as CurrencyCode);
      }
      return fields;
    });
  };

  /**
   * Carry out a plan from `expenseForm` — the pure half of every payer gesture.
   * Null means the gesture is a no-op, which is why each of them can be a
   * single line below.
   */
  const run = (plan: PayerPlan | null): void => {
    if (!plan) return;
    applyPayers(plan.selected, plan.current, plan.locked, amount, plan.typed);
  };

  /**
   * Tap a member. In one-payer mode that replaces whoever was there; in
   * several-payer mode it adds or removes them.
   */
  const togglePayer = (memberId: MemberId): void => {
    setPayerFamily(null);
    // Null is the tap that does nothing — the last payer cannot be removed.
    run(planToggle({ many: manyPayers, payers, locked: effectiveLocks, amount, memberId }));
  };

  /**
   * Switch between the two. Going to several splits the paying evenly between
   * whoever is there so the figures start out adding up; coming back keeps the
   * person who put in the most and hands them the whole bill, because dropping
   * the largest contributor is the one collapse nobody means.
   */
  const setManyPayers = (many: boolean): void => {
    if (many || payers.size <= 1) {
      setPayerMode(many ? 'many' : 'one');
      return;
    }
    const plan = planCollapseToOne({ payers, amount });
    if (!plan) return;
    const keeping = plan.selected[0]!;
    const member = (members.data ?? []).find((row) => row.id === keeping);
    const name = member ? displayName(member, viewerId) : t.misc.someone;
    // Collapsing is not undoable inside the form: going back to several payers
    // re-divides evenly, so the figures somebody typed are gone either way. On
    // a bill that already records several payers those figures are recorded
    // facts, and this is a text link sitting next to an ordinary one — near
    // enough to a save button to be worth a question first.
    void confirm({
      title: t.expense.collapsePayersTitle,
      body: fill(t.expense.collapsePayersBody, { name }),
      confirmLabel: t.expense.collapsePayersConfirm,
      cancelLabel: t.cancel,
      tone: 'danger',
    }).then((ok) => {
      if (!ok) return;
      setPayerMode('one');
      run(plan);
    });
  };

  // Who may add or remove a bill against this expense: a party to it (its author
  // or one of its payers), which is what the attach RPCs enforce. An admin who is
  // not a party may still remove the legacy group-visible bill — the same split
  // of powers the expense screen applies.
  const editingVersion = editing?.currentVersion;
  const isExpenseParty = canRewrite(editingVersion, myMemberId);
  const iAmGroupAdmin =
    (members.data ?? []).find((row) => isViewer(row, viewerId) && row.left_at === null)?.role ===
    'admin';

  // The first auto-fetched rate saved for a currency becomes the trip's rate, so
  // the next bill in it opens already converted. Admin-only because the RPC is,
  // and insert-only-if-absent on the server, so a queued pin replayed late can
  // never overwrite a rate another admin chose. Queued, so it works offline.
  const pinAfterSave = (): void => {
    const record = shouldPinOnSave({
      isAdmin: iAmGroupAdmin,
      pinnedCurrencies: (groupFxRates.data ?? []).map((row) => row.from),
      currency,
      groupCurrency,
      fx,
      fetched: fetchedRate.current,
    });
    if (!record) return;
    setGroupFxRate.mutate({
      from: record.from,
      num: BigInt(record.num),
      den: BigInt(record.den),
      source: record.source,
      ifAbsent: true,
    });
  };

  /** A figure typed against one payer. Typing locks it; the others absorb. */
  const setPaidEntry = (memberId: MemberId, text: string): void => {
    run(
      planTypedAmount({
        payers,
        // An edit opens with every recorded payer locked, so nobody could absorb
        // the difference; typing there holds only the typed figure, as Add does.
        locked: editing && effectiveLocks.size >= payers.size ? EMPTY_LOCKS : effectiveLocks,
        memberId,
        text,
        currency: currency as CurrencyCode,
      }),
    );
  };

  /** Back to an even split of the paying — the way out of any tangle above. */
  const splitPaidEvenly = (): void => {
    run(planEvenly(payers));
  };

  // Keep the figures answering to the total. React's "adjust state when the
  // input changes" pattern — the same one the seeding above uses — rather than
  // an effect, so a scan that fills in ₹1,240 re-splits the paying in the very
  // render that shows the new total, with no frame in between where the payers
  // and the amount disagree. Typed figures survive it: only the unlocked ones
  // move (see rebalancePayers).
  if (focus === 'payers' && seededFor !== null && !payersFocusApplied) {
    setPayersFocusApplied(true);
    setPayerMode('many');
  }

  const payersKey = `${amount}:${currency}`;
  if (seededFor !== null && payers.size > 0 && payersKey !== payersFor) {
    applyPayers(payerIds, payers, effectiveLocks, amount);
  }

  // Picking from the header pill: a rate typed for the previous currency would
  // convert the wrong thing (and the server rejects it), so clear it — the same
  // reset the old in-card currency chips did.
  const chooseCurrency = (code: string): void => {
    if (code !== currency) {
      setAmount(amountInCurrency(amount, currency as CurrencyCode, code as CurrencyCode));
      setPayers(
        (current) =>
          new Map(
            [...current].map(([id, value]) => [
              id,
              amountInCurrency(value, currency as CurrencyCode, code as CurrencyCode),
            ]),
          ),
      );
      setPaidText(
        Object.fromEntries(
          [...payers].map(([id, value]) => [
            id,
            formatMinorInput(
              amountInCurrency(value, currency as CurrencyCode, code as CurrencyCode),
              code as CurrencyCode,
            ),
          ]),
        ),
      );
      setExacts((current) =>
        Object.fromEntries(
          Object.entries(current).map(([id, value]) => [
            id,
            value
              ? amountInCurrency(
                  BigInt(value),
                  currency as CurrencyCode,
                  code as CurrencyCode,
                ).toString()
              : value,
          ]),
        ),
      );
    }
    setExpenseCurrency(code);
    setFx(null);
    setPickingCurrency(false);
  };

  // Off from the moment Save starts. The draft write is debounced, so a last
  // keystroke just before Save could otherwise land after the save cleared the
  // draft — and the next "Add expense" in this group opened on the old amount.
  const [draftsPaused, setDraftsPaused] = useState(false);

  const draftValue: ExpenseDraft = {
    amount: amount.toString(),
    description,
    splitKind,
    savedUnits,
    splitBy,
    familyBySize,
    payers: Object.fromEntries([...payers].map(([id, paid]) => [id, paid.toString()])),
    lockedPayers: [...lockedPayers],
    currency: expenseCurrency,
    fx,
    participants,
    weights,
    percents,
    exacts,
    category,
    categoryMeta,
    categoryChosen,
    location,
    payee,
    reimbursable,
    baseVersionId: editing?.currentVersion?.id,
    paymentMethod,
    pickedDate,
    pickedTime,
    subEventId,
    isDeposit,
    balanceDueMinor: balanceDueMinor === null ? null : balanceDueMinor.toString(),
    balanceDueDate,
    repeat,
  };
  // An edit writes no draft until something on the form changes: a draft of the
  // untouched form outlived Back and overwrote the saved expense on the next
  // edit. The baseline is taken after the seeding render has settled; once
  // touched it stays touched, so undoing a change is written like any other.
  const draftJson = JSON.stringify(draftValue);
  const [draftBaseline, setDraftBaseline] = useState<{ for: string; json: string } | null>(null);
  useEffect(() => {
    if (seededFor !== null && draftBaseline?.for !== seededFor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot per seed, after the render-time seeding has settled
      setDraftBaseline({ for: seededFor, json: draftJson });
    }
  }, [seededFor, draftBaseline, draftJson]);
  const [touchedFor, setTouchedFor] = useState<string | null>(null);
  if (
    seededFor !== null &&
    touchedFor !== seededFor &&
    draftBaseline?.for === seededFor &&
    draftBaseline.json !== draftJson
  ) {
    setTouchedFor(seededFor);
  }
  const editUntouched = Boolean(expenseId) && touchedFor !== seededFor;

  // Every keystroke, debounced just enough to avoid one write per character.
  useDraft<ExpenseDraft>(draftKey, draftValue, {
    enabled: seededFor !== null && !draftsPaused && !editUntouched,
  });

  // Auto-stamp the current place on a brand-new expense (A43 follow-up), but
  // only ever when the person already granted location on an earlier explicit
  // "Add location" — opening this form must never raise a system prompt (the
  // deferred-permission stance `lib/location` is built around). It runs once,
  // never on an edit (that expense's place is a decision already made, and it
  // may have happened elsewhere), never over a capture/voice/draft that already
  // carried a place, and never over a pin set (or cleared) by hand: the
  // functional set below drops the fix if a value appeared meanwhile. A denied
  // or unavailable fix is simply no location, exactly as before.
  useEffect(() => {
    if (autoLocatedRef.current || seededFor === null) return;
    if (editing || captureId || voice) return;
    // One attempt, whatever the outcome — clearing the pin by hand is never
    // undone, and a draft/seed that already placed it (checked next) is left be.
    autoLocatedRef.current = true;
    if (location) return;
    let active = true;
    void captureLocationIfGranted().then((loc) => {
      // Never override a place set in the meantime — only fill an empty pin.
      if (!active || !loc) return;
      setLocation((current) => current ?? loc);
      // The name is resolved separately, never awaited, so it cannot delay the
      // fix above. Patched in only if the pin still matches this fix — the
      // reader has not since cleared or moved it by hand, or picked a spot.
      void reverseGeocode(loc.lat, loc.lng).then((name) => {
        if (!active || !name) return;
        setLocation((current) =>
          locationUnchanged(current, loc.lat, loc.lng) ? { ...current, name } : current,
        );
      });
    });
    return () => {
      active = false;
    };
  }, [seededFor, editing, captureId, voice, location]);

  const byFamily = useMemo(
    () =>
      savedUnits
        ? unitsFromSnapshot(savedUnits, group.data?.units, (id) => {
            const member = (members.data ?? []).find((row) => row.id === id);
            return member ? displayName(member, viewerId) : t.misc.someone;
          })
        : familiesOn && splitBy === 'families'
          ? (group.data?.units ?? null)
          : null,
    [savedUnits, group.data?.units, members.data, viewerId, t.misc.someone, familiesOn, splitBy],
  );
  const splitParams: SplitParams = useMemo(
    () =>
      splitParamsFor({
        splitKind,
        weights,
        percents,
        exacts,
        participants,
        currency,
        byFamily,
        familyBySize,
        savedUnits,
      }),
    [
      splitKind,
      weights,
      percents,
      exacts,
      currency,
      participants,
      byFamily,
      familyBySize,
      savedUnits,
    ],
  );

  // Preview with the same engine the server uses; if they ever disagree the
  // server wins and tells us why (SHARE_MISMATCH).
  const preview = useMemo(
    () =>
      previewShares({ amount, currency, params: splitParams, participants, seed: targetExpenseId }),
    [amount, currency, splitParams, participants, targetExpenseId],
  );

  // Why the split does not add up, if it does not: an exact split's money left
  // over (or over-assigned) first — only once there is a bill to measure
  // against — then the weighted check (lib/expenseEdit.splitIssueFor, shared
  // with the expense screen's split pop-up).
  const splitIssue = splitIssueFor(
    {
      splitKind,
      weights,
      percents,
      exacts,
      participants: byFamily
        ? Object.keys(splitParams.kind === 'units' ? splitParams.units : {})
        : participants,
      currency,
      amount,
    },
    t.expense,
    locale,
  );

  if (group.isLoading || members.isLoading || restored.loading) {
    // Shell first: the back button and title paint instantly on navigation, and
    // only the form body waits on the mirror read (a few ms at launch). A bare
    // full-screen spinner used to leave a headerless blank while it loaded.
    return (
      <Screen edges={[]}>
        {/* The same banner the loaded form opens on, so the top does not repaint
            once the mirror read lands. */}
        <View style={{ paddingHorizontal: theme.spacing.xl }}>
          <ExpenseBanner title={editing ? t.expense.edit : t.addExpense} subtitle="" />
        </View>
        <View style={{ paddingTop: theme.spacing.xxxl, alignItems: 'center' }}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      </Screen>
    );
  }

  if (!group.data) {
    return <GroupNotFound groupId={groupId} />;
  }

  const submit = async (): Promise<void> => {
    // Read-only once the guest trial is up (ADR-006 addendum): the group and its
    // history stay visible, but a new or edited expense sends them to sign up.
    if (guard.blockWrite() || saveMoment.done) return;
    setError(null);
    if (saveOnlyMe) {
      setSaving(true);
      setDraftsPaused(true);
      try {
        await upsertPersonal.mutateAsync(
          onlyMeRecord({
            amount,
            currency,
            category,
            description,
            date: expenseDate,
            paymentMethod,
          }),
        );
        await clearDraft(draftKey);
        toast.show(t.spacePrivacy.savedToPersonal, 'positive');
        if (!expenseId) noteTypedExpense();
        if (viewerId) void noteLastPayment(viewerId, 'personal', paymentMethod);
        saveMoment.play(() => router.back());
      } catch (caught) {
        setDraftsPaused(false);
        setError(friendlyError(caught, t.couldNotSave, 'expense.save'));
      } finally {
        setSaving(false);
      }
      return;
    }
    if (effectiveIsDeposit && !description.trim() && !namePrompted) {
      setNamePrompted(true);
      return;
    }
    // The same check the server makes. Catching it here means a bill that does
    // not add up is a sentence under the button rather than a PAYER_MISMATCH
    // that comes back minutes later off a queue.
    if (payerProblem) {
      setError(payerMessage);
      return;
    }
    // The mirror may have caught up with a removal since the form opened.
    // Someone who left is dropped from an equal or shares split (said in one
    // line); typed amounts are sent back for a re-check. A bill already holding
    // their share keeps it.
    const nameOf = (ids: readonly string[]): string =>
      ids
        .map((id) => (everyoneEver.data ?? []).find((member) => member.id === id))
        .map((member) => (member ? displayName(member, viewerId) : t.misc.someone))
        .join(', ');
    const check = checkParticipants(
      everyoneEver.data,
      participants,
      byFamily ? 'units' : splitKind,
      editingVersion?.shares.map((share) => share.member_id),
      preview,
    );
    if (check.status === 'blocked') {
      setError(fill(t.expense.leftRecheckAmounts, { name: nameOf(check.ids) }));
      return;
    }
    const saveParticipants = check.status === 'dropped' ? check.participants : participants;
    // Said once, in the save toast (the form is gone by then). A leaver who was
    // on the split for nothing needs no sentence.
    const leftNote =
      check.status === 'dropped' && check.moved.length > 0
        ? fill(t.expense.leftNotIncluded, { name: nameOf(check.moved) })
        : null;
    if (check.status === 'dropped') setParticipants(check.participants);
    setSaving(true);
    setDraftsPaused(true);
    try {
      // Straight into the durable queue: this returns as soon as the mutation
      // is on disk, so the expense is saved whether or not there is a network.
      // The bill image, if any, was uploaded to R2 the moment it was scanned or
      // attached (persistReceipt) — the ledger write carries only the money.
      //
      // The payload is built by the same function the expense screen's pop-ups
      // use (lib/expenseEdit.expenseWritePayload): blank description stays
      // blank, every payer is serialised, the note and receipt link are carried
      // through from the version being edited (the write nulls whatever it is
      // not given), `expectedShares` is seeded with this expense's id, and
      // `baseVersionNo` lets the server spot a concurrent edit (TDR §4.4).
      const writePayload = expenseWritePayload({
        expenseId: targetExpenseId,
        state: {
          amount,
          description,
          category,
          categoryMeta,
          // A chosen day wins outright. Untouched, a capture keeps the day it
          // was caught, a saved expense keeps the day it has, and only a new
          // one is today's (expenseDateFor).
          expenseDate,
          occurredAt,
          currency,
          fx,
          splitKind,
          byFamily,
          familyBySize,
          savedUnits,
          participants: saveParticipants,
          weights,
          percents,
          exacts,
          payers,
          paymentMethod,
          location,
          payee,
          reimbursable,
          subEventId: effectiveSubEventId,
          isDeposit: effectiveIsDeposit,
          balanceDueMinor: effectiveIsDeposit ? balanceDueMinor : null,
          balanceDueDate: effectiveIsDeposit ? balanceDueDate : null,
        },
        editing: editing?.currentVersion,
      });
      const writeExpense = (): Promise<unknown> =>
        mutate(
          expenseId ? MutationKind.ExpenseUpdate : MutationKind.ExpenseCreate,
          groupId,
          poolDefault && splitThis ? { ...writePayload, splitThisOne: true } : writePayload,
        );
      const movedFrom = !expenseId && movePersonal ? movePersonal : null;
      if (movedFrom) {
        // Split / move to trip: the personal entry goes only after the group
        // save succeeded; a failed save throws before the delete is reached.
        const record = personalRecords.find((r) => r.id === movedFrom);
        const result = await moveAfterSave(writeExpense, () =>
          removePersonal.mutateAsync(movedFrom),
        );
        if (record && result.removed) {
          rememberMove({
            personalId: movedFrom,
            data: record.data,
            groupId,
            expenseId: targetExpenseId,
          });
        }
      } else {
        await writeExpense();
      }
      // The rule goes in only after the expense is safely queued. Its id comes
      // from the expense's, so saving again after a failure later in this
      // function finds the same rule instead of making a second.
      if (repeat && !expenseId) {
        try {
          await createRecurring.mutateAsync({
            ruleId: deterministicId(`recurring:${targetExpenseId}`),
            template: {
              description: String(writePayload.description ?? ''),
              category: (writePayload.category as string | null) ?? null,
              currency: String(writePayload.currency),
              amount,
              splitParams: writePayload.splitParams as SplitParams,
              participants: writePayload.participants as MemberId[],
              payers: Object.fromEntries(
                Object.entries(writePayload.payers as Record<string, string>).map(([id, value]) => [
                  id,
                  BigInt(value),
                ]),
              ),
            },
            when: {
              frequency: repeat.frequency,
              interval: repeat.interval,
              secondDay: repeat.secondDay,
              anchorDate: expenseDate,
              skipFirst: true,
            },
          });
        } catch (ruleError) {
          reportHandled(ruleError, 'expense.repeat');
          setScanNote(t.groupRecurring.couldNotSave);
        }
      }
      // Paying a vendor's balance: the advance it settles is rewritten with its
      // balance cleared (a new version of that expense, via the ordinary edit
      // path), so the Vendors tab shows the vendor as paid off.
      if (!expenseId && settlesExpenseId) {
        const advance = expenses.rows.find((row) => row.id === settlesExpenseId);
        const advanceVersion = advance?.currentVersion;
        // Only the advance's author or a payer may edit it (same rule as the
        // editor); anybody else's payment still saves, the balance stays.
        const mayEdit = canRewrite(advanceVersion, myMemberId);
        if (advance && advanceVersion && mayEdit && !advance.deleted_at) {
          await mutate(
            MutationKind.ExpenseUpdate,
            groupId,
            expenseWritePayload({
              expenseId: settlesExpenseId,
              state: withBalanceCleared(editStateFromVersion(advanceVersion, myMemberId)),
              editing: advanceVersion,
            }),
          );
        }
      }
      pinAfterSave();
      await clearDraft(draftKey);
      // The receipts held for a new expense can go now (see sendHeldReceipts).
      if (!expenseId) {
        saved.current = true;
        void sendHeldReceipts(targetExpenseId);
      }
      // The expense exists now; closing the capture removes it from the inbox
      // and records which expense it became (A34). Done before leaving so a
      // successful save never leaves the capture orphaned in the list.
      if (captureId) {
        await assignCapture.mutateAsync({ captureId, groupId, expenseId: targetExpenseId });
      }

      // Only now — the expense is saved — does the kept bill go to R2, so an
      // abandoned add never orphans an object. The upload is best-effort and
      // never un-saves the money: on failure the person is told why (an over-cap
      // refusal points at the upgrade) and left on the screen, where saving again
      // re-attempts the upload (the money write is idempotent by expense id),
      // rather than being navigated away with the bill silently lost.
      if (pendingReceipt) {
        try {
          await uploadExpenseReceipt({
            groupId,
            expenseId: targetExpenseId,
            base64: pendingReceipt.base64,
            mimeType: pendingReceipt.mimeType,
          });
          setPendingReceipt(null);
        } catch (uploadError) {
          if (uploadError instanceof NotUploaderError) {
            // Somebody else kept this expense's bill. Saving again would only be
            // refused again, so the new photo is dropped and the reason shown;
            // the expense itself is already saved.
            setPendingReceipt(null);
            setScanNote(t.storage.notUploader);
            return;
          }
          setScanNote(
            uploadError instanceof StorageCapError ? t.storage.full : t.expense.photoNotUploaded,
          );
          return;
        }
      }

      toast.show(
        [
          saveToastText(t, {
            kind: 'expense',
            editing: Boolean(expenseId),
            label: [description.trim(), format(money(amount, currency), { locale })]
              .filter(Boolean)
              .join(' · '),
            offline: isQueuedOffline(syncStatus),
          }),
          leftNote,
        ]
          .filter(Boolean)
          .join(' '),
        'positive',
        undefined,
        leftNote ? 7000 : undefined,
      );
      if (viewerId) void noteLastPayment(viewerId, groupId, paymentMethod);
      if (!expenseId) noteTypedExpense();
      saveMoment.play(() => {
        router.back();
        if (!expenseId) void requestFirstExpensePushPrompt();
        if (viewerId && !movedFrom) {
          void afterGroupExpense(
            viewerId,
            isPro,
            !isQueuedOffline(syncStatus),
            groupId,
            targetExpenseId,
            Boolean(expenseId),
          );
        }
      });
    } catch (caught) {
      // Not saved: what was typed is still the only copy, so keep drafting it.
      quietAdsFor();
      setDraftsPaused(false);
      setError(friendlyError(caught, t.couldNotSave, 'expense.save'));
    } finally {
      setSaving(false);
    }
  };

  /**
   * What this person is down for, in money, as the number beside their name
   * changes.
   *
   * The preview is the ledger's own arithmetic and is what gets saved, so it
   * wins whenever it exists. It does not exist while the percentages are still
   * short of 100 — `computeShares` refuses that, rightly — and staying blank
   * until the last field is right hides the one number somebody is typing
   * towards. So the incomplete case falls back to this line's own share of the
   * total: 20% of ₹300 is ₹60 whatever the other rows say, and the message
   * under the list is what says the column does not add up yet.
   */
  const lineAmount = (memberId: MemberId): bigint =>
    lineAmountFor(memberId, preview, { splitKind, percents, amount });

  /**
   * Keep the bill (E2): upload it to the group's R2 storage under the expense id
   * (A44), so any member can open it later and the owner can from any device. A
   * group receipt in R2 is group-readable — the `r2-sign` edge authorises a read
   * by group membership — which is the visibility the old E3 "share" toggle used
   * to arrange by hand. The image counts against the group's storage ceiling
   * (ADR-011); only the money rides the expense sync.
   *
   * The local image is shown as the thumbnail at once; the bytes are held and
   * only uploaded to R2 once the expense is saved ({@link submit}), so an add the
   * person abandons never leaves an orphaned object behind.
   */
  const stageReceipt = (picked: PickedImage): void => {
    setReceiptUri(picked.uri);
    setReceiptPath(expenseReceiptPath(groupId, targetExpenseId));
    setPendingReceipt(picked);
  };

  /**
   * Attach a bill the person already has (E1).
   *
   * The escape hatch for when scanning is the wrong tool: the bill is a
   * screenshot of a delivery order, a PDF photographed earlier, or a scan that
   * failed and they would rather attach the picture in their gallery. Unlike a
   * scan it never hits the metered `receipt-parse` path — nothing is recorded
   * server-side, so it does not count against the group's receipt cap and is
   * offered even when the cap is reached. The image is kept and the amount stays
   * theirs to type.
   */
  const attach = async (): Promise<void> => {
    setError(null);
    setScanNote(null);
    let picked: PickedImage | null = null;
    try {
      picked = await pickReceiptImage();
    } catch {
      picked = null;
    }
    if (!picked) return;
    stageReceipt(picked);
  };

  /**
   * Photograph the bill, fill in the two fields somebody was about to type.
   *
   * This screen deliberately does not become an itemizing screen. Most bills
   * are split some way that has nothing to do with what each line cost, and a
   * scan that dragged everybody into claiming items would be worse than typing
   * a total. What it takes is the grand total and the merchant's name; the
   * lines it read are handed to the itemize screen, which is one tap away for
   * the times that matters.
   *
   * ADR-008 still holds: the model proposes and the person confirms. Nothing
   * saves itself, and the amount lands in the same field, editable.
   */
  const scan = async (): Promise<void> => {
    // The cap decides the button below, but guard here too: a scan is not free
    // to start (the camera, the OCR, the metered call), and the server would
    // refuse to record it anyway.
    if (receiptTapAction(capStatus) !== 'scan') return;
    setError(null);
    setScanNote(null);
    let picked: Awaited<ReturnType<typeof captureReceipt>> = null;
    try {
      picked = await captureReceipt();
    } catch {
      picked = null;
    }
    if (!picked) return;
    await decodePhoto(picked);
  };

  /**
   * Reads a bill already in hand, exactly as a fresh scan does: on-device OCR
   * first, the image only when that fails, then the amount, merchant and items.
   * Shared by the camera scan and a photo shared in from another app.
   */
  const decodePhoto = async (picked: PickedImage): Promise<void> => {
    setScanning(true);
    try {
      // Read the text on the phone first: the photograph never leaves the
      // device when it works, and it costs about a tenth as much. A dark or
      // blurred bill falls back to sending the image, which reads it better.
      const recognised = await recogniseReceipt(picked.uri);
      const result = await withScanCredits(
        async () =>
          recognised
            ? await scanReceiptText({
                groupId,
                rawText: recognised.text,
                currency,
                source: 'camera',
              })
            : await scanReceipt({
                groupId,
                base64: picked.base64,
                mimeType: picked.mimeType,
                currency,
              }),
        (n) => toast.show((n === 1 ? t.credits.usedOne : t.credits.used).replace('{n}', String(n))),
      );

      if (result.parsed.grandTotal > 0) setAmount(BigInt(result.parsed.grandTotal));
      if (result.parsed.merchant && !description.trim()) setDescription(result.parsed.merchant);
      setScannedItems(result.parsed.items.length);

      // Keep the photographed bill too (E2): upload it to the group's R2 storage
      // so the owner and every member can view it later. The scan's own server
      // receipt is a separate thing (the metered parse); this is the kept copy.
      stageReceipt(picked);

      // Kept for the itemize screen in case they want it. Nobody should have to
      // photograph the same bill twice, and a scan is metered (ADR-011).
      void syncEngine.saveDraft(handoverKey(groupId), {
        parsed: result.parsed,
        receiptId: result.receiptId,
        at: Date.now(),
      });

      setScanNote(
        result.check.reconciles && result.check.problems.length === 0
          ? t.expense.scanReconciles
          : result.check.problems[0]
            ? receiptProblemText(
                result.check.problems[0],
                t.itemize,
                result.parsed.items.map((item) => item.label),
              )
            : t.expense.scanCheckTotal,
      );

      // The receipt just landed, so the cached cap count is now stale. Refresh
      // the gate before another scan can start from a wrong number.
      await queryClient.invalidateQueries({ queryKey: ['receiptCap', groupId] });
    } catch (caught) {
      if (isScanQuotaMessage((caught as { message?: unknown } | null)?.message)) {
        void adOffer.offer('scan');
      }
      setError(friendlyError(caught, t.couldNotScan, 'expense.scan'));
    } finally {
      setScanning(false);
    }
  };

  const toggleParticipant = (memberId: MemberId): void => {
    setSavedUnits(null);
    setParticipants((current) =>
      current.includes(memberId)
        ? current.filter((item) => item !== memberId)
        : [...current, memberId],
    );
  };

  // A family's tick: everyone in it comes in, or — when they all already are —
  // everyone in it goes out.
  const toggleFamily = (memberIds: readonly MemberId[]): void => {
    setSavedUnits(null);
    setParticipants((current) =>
      memberIds.every((id) => current.includes(id))
        ? current.filter((id) => !memberIds.includes(id))
        : [...current, ...memberIds.filter((id) => !current.includes(id))],
    );
  };

  // Ticks everyone in. Whoever is already in keeps their place in the list.
  const selectAllParticipants = (): void => {
    setSavedUnits(null);
    setParticipants((current) => [
      ...current,
      ...activeMembers(members.data)
        .map((member) => member.id)
        .filter((id) => !current.includes(id)),
    ]);
  };

  // Why Save is disabled, in one line, so a greyed-out button is never a dead
  // end the person has to guess their way out of. A broken split already prints
  // its own reason in the split card, so it is not repeated here; `saving` is a
  // transient state, not something to instruct around.
  // The payer side's complaint, in money the person can read. `delta` is signed:
  // positive is still to hand out, negative is more claimed than the bill.
  const payerMessage = payerIssueFor({ amount, payers, currency }, t.expense, locale);

  const saveHint =
    amount === 0n || !isAmountWithinLimit(amount)
      ? t.expense.saveNeedsAmount
      : participants.length === 0
        ? t.expense.saveNeedsWho
        : // Only worth saying once the bill has a total: "₹0 left to assign" on an
          // empty form is noise, not guidance.
          payerMessage;
  // A soft heads-up above Save when the same name, day and amount is already in
  // this group. Never blocks the save.
  const duplicate =
    !editing && !saveOnlyMe
      ? typedDuplicate({
          rows: expenses.rows,
          description,
          date: expenseDate,
          currency,
          amount,
          excludeId: targetExpenseId,
        })
      : null;
  const canSave =
    amount > 0n &&
    isAmountWithinLimit(amount) &&
    participants.length > 0 &&
    preview !== null &&
    splitIssue === null &&
    payerProblem === null;

  // The bottom-bar sub-line. When an equal split lands the same amount on every
  // head, say it in money — "3 people owe ₹200 each" — which is the number
  // people actually care about; otherwise the plain headcount.
  const previewValues = preview ? [...preview.values()] : [];
  const evenEach =
    previewValues.length > 0 && previewValues.every((value) => value === previewValues[0])
      ? previewValues[0]
      : null;
  // Calm: the second card of rows stays folded, except where it holds what the bill is about.
  const moreShown = moreOpen || Boolean(editing) || isDeposit;
  const savePreview = saveOnlyMe
    ? t.spacePrivacy.onlyMeTitle
    : poolDefault && !splitThis
      ? t.household.splitThisOneHint
      : participants.length === 0
        ? t.extras.savedStraightAway
        : evenEach !== null && amount > 0n
          ? plural(locale, participants.length, t.expense.oweEach).replace(
              '{amount}',
              format(money(evenEach, currency), { locale, trimZeros: true }),
            )
          : plural(locale, participants.length, t.memberCount);

  const payersNode = (
    <PayersEditor
      calm={calm}
      members={members.data ?? []}
      viewerId={viewerId}
      payers={payers}
      paidText={paidText}
      manyPayers={manyPayers}
      amount={amount}
      currency={currency}
      message={payerMessage}
      leading={
        familiesOn && !manyPayers
          ? Object.entries(group.data?.units ?? {}).map(([id, unit]) => {
              const head = headOf(unit);
              if (!head || !(members.data ?? []).some((member) => member.id === head)) return null;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="radio"
                  accessibilityState={{
                    selected: payerFamily === id && payers.has(head),
                  }}
                  accessibilityLabel={`${t.paidBy}: ${unit.name}`}
                  onPress={() => {
                    seedSolePayer(head, amount);
                    setPayerFamily(id);
                  }}
                  style={{
                    width: PAYER_TILE_WIDTH,
                    alignItems: 'center',
                    gap: 4,
                    opacity: payerFamily === id ? 1 : 0.45,
                  }}
                >
                  <RowTile tint={theme.color.brandSoft}>
                    <Ionicons name="people-outline" size={iconSize.lg} color={theme.color.brand} />
                  </RowTile>
                  <Text variant="micro" numberOfLines={1}>
                    {unit.name}
                  </Text>
                </Pressable>
              );
            })
          : null
      }
      onToggle={togglePayer}
      onEntry={setPaidEntry}
      onEvenly={splitPaidEvenly}
      onMany={setManyPayers}
    />
  );

  return (
    // No safe-area edges: this screen reserves neither end itself. The hero pads
    // the status bar into its own gradient at the top, and the action bar pads
    // the navigation bar into its own fill at the bottom, so both surfaces run
    // to the screen edge instead of floating on a strip of page colour — the
    // grammar the app's bottom bar already uses.
    //
    // It also settles where a picker sheet lands. `SheetOverlay` is drawn in
    // this tree, absolutely positioned to the bottom, and an absolute child is
    // laid out inside its parent's padding: with a bottom inset on the Screen
    // the sheet stopped short of the screen edge, its scrim left the navigation
    // bar unwashed, and the sheet then reserved the same inset a second time
    // under its own last row.
    <Screen edges={[]} style={calm && page ? { backgroundColor: page } : undefined}>
      {/* The action bar is pinned to the bottom edge, outside the scroll, and a
          split-share field can be the focused input — on iOS the soft keyboard
          would slide up over both. Lifting the scroll + bar together keeps the
          running total, Save, and the field you are typing in above the
          keyboard. Android resizes the window itself (adjustResize), so it needs
          no behaviour. The currency sheet sits outside this wrapper so it stays
          anchored to the screen, not shoved by the keyboard-avoid. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <StatusScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          // Most of what used to be separate blocks here — facts, paid by,
          // split, location — is one dense card now, so this gutter only ever
          // separates the receipt row, the note, that card, and (rarely) the
          // FX rate. `md` between them keeps the grouping legible without
          // spending height a dense card no longer needs it to.
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            // The banner runs to the top edge, under the status bar.
            paddingTop: 0,
            paddingBottom: footerHeight + clearance,
            gap: theme.spacing.md,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {calm ? (
            <AddExpenseCalmHeader
              title={editing ? t.expense.edit : t.addExpense}
              groupName={groupLabel(group.data, members.data ?? [], viewerId)}
            />
          ) : (
            <ExpenseBanner
              title={editing ? t.expense.edit : t.addExpense}
              subtitle={groupLabel(group.data, members.data ?? [], viewerId)}
            />
          )}

          {draftRestored ? (
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {t.expense.draftRestored}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDraftsPaused(true);
                  void clearDraft(draftKey).then(() => router.back());
                }}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: theme.spacing.sm,
                }}
              >
                <Text variant="caption" tone="brand">
                  {t.expense.draftDiscard}
                </Text>
              </Pressable>
            </Row>
          ) : null}

          {/* The amount, laid over the banner's bottom edge: the one number the
            screen is for, with the currency it is counted in beside it. */}
          <AmountFrame
            calm={calm}
            style={{
              padding: theme.spacing.md,
              marginTop: -(theme.spacing.md + theme.spacing.lg),
            }}
          >
            <Row
              style={{
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.spacing.md,
                // Calm: the number is centred with the currency pill under it.
                ...(calm ? { flexDirection: 'column' as const } : null),
              }}
            >
              <View
                style={{ flex: calm ? 0 : 1, minWidth: 0, alignSelf: calm ? 'stretch' : undefined }}
              >
                {calm ? null : (
                  <Text variant="caption" tone="muted">
                    {t.captures.amount}
                  </Text>
                )}
                <AmountField
                  fontFamily={calm ? serif : undefined}
                  large={calm}
                  label={t.common.amountField}
                  currency={currency}
                  value={amount}
                  onChange={setAmount}
                  align={calm ? 'default' : 'start'}
                  onFocus={() => setEditingDate(false)}
                  // Opened by tapping the total on the expense screen: land in
                  // the amount field with the keyboard already up.
                  // Calm keeps the keypad closed until the amount is tapped.
                  autoFocus={focus === 'amount' || (!expenseId && !focus && !calm)}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t.captures.currencyLabel}: ${currency}`}
                onPress={() => setPickingCurrency(true)}
                hitSlop={10}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  // The code is the one part of this row that must never be
                  // ambiguous, so the pill keeps its own width.
                  flexShrink: 0,
                  minHeight: 44,
                  paddingHorizontal: theme.spacing.md,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.color.brandSoft,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text variant="subheading" tone="brand">
                  {currencySymbol(currency)}
                </Text>
                <Text variant="subheading" tone="brand">
                  {currency}
                </Text>
                <Ionicons name="chevron-down" size={iconSize.base} color={theme.color.brand} />
              </Pressable>
            </Row>
          </AmountFrame>

          {/* The bill, first — the order the expense screen reads in.

            Viewing a bill puts its receipts at the top, above the card of facts
            and above the split; the form used to put them third, after the note
            and the day, so the same expense told its story in two different
            orders depending on whether you were reading it or writing it. The
            bill is also the thing a person is most often holding when they open
            this screen, and scanning it fills in the amount and the note below —
            so it belongs before the fields it populates, not after them.

            The bill is still a shortcut, not the screen: two small actions
            rather than a card that makes this look like a receipt scanner. Scan
            is metered and gives way when the group is capped; Add photo keeps an
            image on the device and never records a receipt server-side, so it
            is offered even at the cap.

            New expenses only. On an edit the gallery below is already the place
            bills are added and removed — it carries its own add tile — so these
            two would be a second door to the same room, one of which (scan)
            would also re-read a bill that has already been entered. */}
          <View style={{ gap: theme.spacing.xs }}>
            {/* The bill, as one slim row rather than a pair of ghost buttons
              plus the gallery's own "Add receipt" row stacked under them — on a
              brand-new expense those used to be two separate invitations to do
              the same thing. A small disc (a camera glyph, or the thumbnail
              once something is attached via `ExpenseReceipts` below), the
              row's words, and a trailing action: scan while nothing is capped,
              a plain attach once it is. Scanning is the primary tap — a bill is
              usually in hand when this screen opens — and "Add photo" is the
              small pill beside it, the same split `ReceiptField` on the
              no-group capture screen draws. New expenses only: an existing
              one's bills are already managed by the gallery beneath this. */}
            {!editing && !calm ? (
              <Card padded={false} style={{ padding: theme.spacing.md }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    capLocked
                      ? t.expense.addPhoto
                      : scanning
                        ? t.expense.reading
                        : t.expense.scanReceipt
                  }
                  accessibilityHint={
                    capLocked ? t.expense.capReachedBody : t.captureForm.receiptSub
                  }
                  disabled={scanning || saving || (!capLocked && capStatus === 'loading')}
                  onPress={() => (capLocked ? void attach() : void scan())}
                  // The row's trailing control — "Upgrade" once capped, the
                  // "Add photo" pill otherwise — is a `Pressable`/`Button`
                  // nested inside this one, which VoiceOver and TalkBack treat
                  // as a single accessible element: a screen-reader user could
                  // reach the row but never that control. An accessibility
                  // action exposes it as a second, named action on the same
                  // element instead, without changing the sighted layout.
                  accessibilityActions={
                    scanning
                      ? undefined
                      : capLocked
                        ? [{ name: 'upgrade', label: t.expense.capUpgrade }]
                        : [{ name: 'attach', label: t.expense.addPhoto }]
                  }
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === 'upgrade')
                      router.push('/settings/upgrade');
                    else if (event.nativeEvent.actionName === 'attach') void attach();
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    minHeight: 48,
                    gap: theme.spacing.md,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: theme.radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons name="camera-outline" size={iconSize.lg} color={theme.color.brand} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    {/* No line limit: a long Tamil title was cut mid-glyph; the row
                        simply grows a line. */}
                    <Text variant="subheading">
                      {capLocked
                        ? t.expense.addPhoto
                        : scanning
                          ? t.expense.reading
                          : t.expense.scanReceipt}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {capLocked ? t.expense.capReachedBody : t.captureForm.receiptSub}
                    </Text>
                  </View>
                  {scanning ? (
                    <ActivityIndicator color={theme.color.brand} />
                  ) : capLocked ? (
                    <Button
                      label={t.expense.capUpgrade}
                      size="sm"
                      onPress={() => router.push('/settings/upgrade')}
                    />
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.expense.addPhoto}
                      disabled={saving}
                      onPress={() => void attach()}
                      hitSlop={6}
                      style={({ pressed }) => ({
                        paddingHorizontal: theme.spacing.md,
                        paddingVertical: theme.spacing.sm,
                        borderRadius: theme.radius.pill,
                        backgroundColor: theme.color.brandSoft,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                        {t.expense.addPhoto}
                      </Text>
                    </Pressable>
                  )}
                </Pressable>
              </Card>
            ) : null}
            {scanNote ? (
              <Text variant="caption" tone="brand">
                {scanNote}
              </Text>
            ) : null}

            {/* The bills kept against this expense — the same gallery the expense
              screen shows, not a second design for the same thing. `externalAdd`
              on a new expense: the row above already owns adding (scan or
              attach), so the gallery draws only once something exists rather
              than repeating its own "Add receipt" invitation under it.

              On a new expense there is no row to attach to yet, so the gallery
              runs in draft mode: what is added is parked on the device, held,
              and sent once the save lands (see `saved` above). */}
            {editing || !expenseId ? (
              <ExpenseReceipts
                groupId={groupId}
                expenseId={targetExpenseId}
                draft={!expenseId}
                canManage={editing ? isExpenseParty : true}
                canRemoveLegacy={isExpenseParty || iAmGroupAdmin}
                legacyReceiptPath={receiptUri ? receiptPath : null}
                legacyReceiptUri={pendingReceipt?.uri}
                externalAdd={!editing}
                onLegacyRemoved={() => {
                  setReceiptUri(null);
                  setReceiptPath(null);
                }}
              />
            ) : null}

            {scannedItems > 0 && !editing ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace(`/group/${groupId}/itemize`)}
              >
                <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                  {`${plural(locale, scannedItems, t.expense.scanReadItemsCta)} →`}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* "How much" and "what for" are the whole of the common case. The
            amount is in the hero above and the note is here, with only the bill
            between them — and the bill is what fills both in when it is scanned,
            so it is on the way to the note rather than in front of it. The names
            are handed to the recogniser as hints; a general model guesses at
            Indian names and the note is where they turn up. */}
          {/* One line, not several: the note is a short "what for", and a tall
            multiline well cost more height than anything else on this screen
            ever needed back. The field still scrolls its own text if someone
            types past the edge — nothing is lost, it just no longer grows the
            screen to show it. */}
          {calm ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <DescriptionField
                  value={description}
                  onChange={setDescription}
                  placeholder={
                    isDeposit
                      ? t.eventOrganizer.vendorNamePlaceholder
                      : t.expense.descriptionPlaceholder
                  }
                  accessibilityLabel={isDeposit ? t.eventOrganizer.vendorNameLabel : t.description}
                  hints={nameHints}
                  autoFocus={focus === 'description'}
                  card
                />
              </View>
              <CategoryChipCalm
                value={category}
                meta={categoryMeta}
                onPress={() => setPickingCategory(true)}
              />
            </Row>
          ) : (
            <DescriptionField
              value={description}
              onChange={setDescription}
              placeholder={
                isDeposit
                  ? t.eventOrganizer.vendorNamePlaceholder
                  : t.expense.descriptionPlaceholder
              }
              accessibilityLabel={isDeposit ? t.eventOrganizer.vendorNameLabel : t.description}
              hints={nameHints}
              autoFocus={focus === 'description'}
              card
            />
          )}

          {/* The three facts nearly every bill has — what kind, who paid, which
            day — as one card of stacked rows: a tinted disc, the field's name
            small over its answer. `DetailRows` puts a hairline between each
            pair. "Paid by" still unfolds its picker in place, closed on the
            common shape (one payer) and open on its own when it is not. The
            day opens the native dialogs on Android and an inline picker on iOS.
            Everything else about the bill sits in the card under the split. */}
          {calm ? (
            <>
              {/* Paid by: the people as chips, always in view; several payers still one tap away. */}
              <Card
                padded={false}
                style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}
                onLayout={(event) => {
                  if (focus !== 'payers' || scrolledToPayers.current) return;
                  scrolledToPayers.current = true;
                  const top = Math.max(
                    0,
                    event.nativeEvent.layout.y - insets.top - theme.spacing.lg,
                  );
                  requestAnimationFrame(() =>
                    scrollRef.current?.scrollTo({ y: top, animated: true }),
                  );
                }}
              >
                <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text variant="subheading" accessibilityRole="header">
                    {t.paidBy}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {t.calmScreens.addTapToChange}
                  </Text>
                </Row>
                {payersNode}
              </Card>
            </>
          ) : (
            <Card padded={false} style={{ paddingHorizontal: theme.spacing.md }}>
              <DetailRows>
                <CategoryRow
                  value={category}
                  meta={categoryMeta}
                  onPress={() => setPickingCategory(true)}
                  label={t.captureForm.category}
                  tinted
                  dense
                  stacked
                />

                {/* Who paid — on an edit as much as on a new expense, and now as
                many people as actually put money in. Collapsed, the row says
                who in a word ("You", "You +2"); tapping it unfolds the same
                lane of avatars — and, once several are on it, each one's own
                figure — this used to carry in a card of its own below.
  
                The picker used to be hidden the moment the form opened on an
                existing bill, so the correction people most often come back
                to make had no control anywhere on the screen; and it was
                single-select, so "she got the taxi, I got the tickets" had to
                be entered as two expenses. Both fixes are unchanged here. */}
                <View
                  onLayout={(event) => {
                    if (focus !== 'payers' || scrolledToPayers.current) return;
                    scrolledToPayers.current = true;
                    const top = Math.max(0, event.nativeEvent.layout.y - theme.spacing.lg);
                    requestAnimationFrame(() =>
                      scrollRef.current?.scrollTo({ y: top, animated: true }),
                    );
                  }}
                >
                  <DetailRow
                    icon="people-outline"
                    tint={theme.tint.sky}
                    dense
                    stacked
                    label={t.paidBy}
                    value={payerSummary}
                    expanded={showPayerSection}
                    onPress={() => setPayerSectionChoice(!showPayerSection)}
                  />
                  {showPayerSection ? payersNode : null}
                </View>

                {/* One row for the day and the time: "Mon, 5 Oct · 8:17 PM", or just
                    the day while no time is set. Android opens the native date
                    then time dialogs; iOS unfolds one inline date-and-time sheet. */}
                <View>
                  <DetailRow
                    icon="calendar-outline"
                    tint={theme.tint.pink}
                    dense
                    stacked
                    label={t.captures.date}
                    value={
                      shownTime != null
                        ? `${showDate(expenseDate, locale)} · ${showTime(shownTime, locale)}`
                        : showDate(expenseDate, locale)
                    }
                    expanded={Platform.OS === 'ios' ? editingDate : undefined}
                    onPress={() => {
                      if (Platform.OS === 'android') openAndroidDateTime();
                      else setEditingDate((open) => !open);
                    }}
                  />
                  {Platform.OS === 'ios' && editingDate ? (
                    <View>
                      <DateTimePicker
                        value={mergeDateAndTime(expenseDate, pickerTime(shownTime, openedAt))}
                        mode="datetime"
                        display="inline"
                        onChange={applyDateTime}
                      />
                      <Button label={t.common.done} onPress={() => setEditingDate(false)} />
                    </View>
                  ) : null}
                </View>
              </DetailRows>
            </Card>
          )}

          {/* How the bill divides: the ways to split, who is in it, and what each
            owes. New expenses can still split line by line from here. */}
          {poolDefault ? (
            <Card padded={false} style={{ padding: theme.spacing.md, gap: theme.spacing.xs }}>
              <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="subheading" accessibilityRole="header">
                  {t.household.splitThisOne}
                </Text>
                <Toggle
                  value={splitThis}
                  onValueChange={(next) => {
                    setSplitThis(next);
                    if (!next) {
                      setSavedUnits(null);
                      setSplitKind(SplitKind.Equal);
                    }
                  }}
                  accessibilityLabel={t.household.splitThisOne}
                />
              </Row>
              {splitThis ? null : (
                <Text variant="caption" tone="muted">
                  {t.household.splitThisOneHint}
                </Text>
              )}
            </Card>
          ) : null}
          {poolDefault && !splitThis ? null : (
            <Card
              padded={false}
              style={{ padding: theme.spacing.md, gap: theme.spacing.md }}
              // Opened from a bill's "Who owes what" Edit: land on the split,
              // not on the amount at the top of a long form.
              onLayout={(event) => {
                if (focus !== 'split' || scrolledToSplit.current) return;
                scrolledToSplit.current = true;
                // The form runs edge to edge under the status bar, so the
                // heading needs that much more room to land in view.
                const top = Math.max(0, event.nativeEvent.layout.y - insets.top - theme.spacing.lg);
                requestAnimationFrame(() =>
                  scrollRef.current?.scrollTo({ y: top, animated: true }),
                );
              }}
            >
              <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="subheading" accessibilityRole="header">
                  {calm && splitKind === SplitKind.Equal && !changeSplit
                    ? t.calmScreens.addSplitEqually
                    : t.expense.howToSplit}
                </Text>
                {/* Splitting the bill line by line is another answer to "how is this
                split". New expenses only — an existing one is edited in place,
                not re-itemised. */}
                {!editing ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.expense.splitByItem}
                    onPress={() => router.replace(`/group/${groupId}/itemize`)}
                    hitSlop={LINK_HIT_SLOP}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
                  >
                    <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                      {t.expense.splitByItem}
                    </Text>
                    <Ionicons
                      name={directionalIcon('chevron-forward')}
                      size={iconSize.base}
                      color={theme.color.brand}
                    />
                  </Pressable>
                ) : null}
              </Row>
              {!editing && (members.data ?? []).filter((m) => !m.left_at).length <= 1 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(`/group/${groupId}/invite`)}
                  hitSlop={LINK_HIT_SLOP}
                >
                  <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                    {t.expense.aloneInvite}
                  </Text>
                </Pressable>
              ) : null}
              {calm && splitKind === SplitKind.Equal && !changeSplit ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.calmScreens.addChangeSplit}
                  onPress={() => setChangeSplit(true)}
                  hitSlop={LINK_HIT_SLOP}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                    {t.calmScreens.addChangeSplit}
                  </Text>
                </Pressable>
              ) : (
                <SplitKindSegments
                  value={splitKind}
                  onChange={(next) => {
                    setSavedUnits(null);
                    setLastSplitRestored(false);
                    setSplitKind(next);
                  }}
                />
              )}
              {lastSplitRestored ? (
                <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                    {t.expense.sameSplitAsLastTime}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setLastSplitRestored(false);
                      setSplitBy('families');
                      setSplitKind(SplitKind.Equal);
                      setParticipants(activeMembers(members.data).map((member) => member.id));
                      setWeights({});
                      setPercents({});
                      setExacts({});
                      seedSolePayer(myMemberId, 0n);
                    }}
                    style={{
                      minHeight: 44,
                      justifyContent: 'center',
                      paddingHorizontal: theme.spacing.sm,
                    }}
                  >
                    <Text variant="caption" tone="brand">
                      {t.expense.resetLastSplit}
                    </Text>
                  </Pressable>
                </Row>
              ) : null}
              {/* Custom editors use family rows in the family lens. */}
              {familiesOn ? (
                <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
                  <Text variant="caption" tone="muted">
                    {t.families.splitBy}
                  </Text>
                  <ChipRow<'people' | 'families'>
                    options={[
                      { value: 'people', label: t.families.byPeople },
                      { value: 'families', label: t.families.byFamilies },
                    ]}
                    value={splitBy}
                    onChange={(next) => {
                      setSavedUnits(null);
                      setSplitBy(next);
                    }}
                    variant="brand"
                    onCard
                    wrap
                  />
                </Row>
              ) : null}
              {byFamily && splitKind === SplitKind.Equal ? (
                <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
                  <Text variant="caption" tone="muted">
                    {t.families.eachFamilyPays}
                  </Text>
                  <ChipRow<'same' | 'size'>
                    options={[
                      { value: 'same', label: t.families.same },
                      { value: 'size', label: t.families.bySize },
                    ]}
                    value={familyBySize ? 'size' : 'same'}
                    onChange={(next) => {
                      setSavedUnits(null);
                      setFamilyBySize(next === 'size');
                    }}
                    variant="brand"
                    onCard
                  />
                </Row>
              ) : null}
              <SplitParticipants
                members={(everyoneEver.data ?? []).filter(
                  (member) => !hasLeft(member) || participants.includes(member.id),
                )}
                viewerId={viewerId}
                participants={participants}
                onToggle={toggleParticipant}
                splitKind={splitKind}
                entries={entries}
                onEntryChange={setEntry}
                currency={currency}
                amount={amount}
                lineAmount={lineAmount}
                splitIssue={splitIssue}
                onSelectAll={selectAllParticipants}
                units={byFamily}
                onToggleFamily={toggleFamily}
                calm={calm}
              />
            </Card>
          )}

          {calm ? (
            <View style={{ gap: theme.spacing.xs }}>
              <Row style={{ gap: theme.spacing.sm }}>
                <AddExpenseActionButton
                  icon="calendar-outline"
                  label={t.captures.date}
                  value={
                    shownTime != null
                      ? `${showDate(expenseDate, locale)} · ${showTime(shownTime, locale)}`
                      : showDate(expenseDate, locale)
                  }
                  onPress={() => {
                    if (Platform.OS === 'android') openAndroidDateTime();
                    else setEditingDate((open) => !open);
                  }}
                />
                {!editing ? (
                  <AddExpenseActionButton
                    icon="scan-outline"
                    label={t.calmScreens.addReceipt}
                    value={
                      capLocked
                        ? t.expense.addPhoto
                        : scanning
                          ? t.expense.reading
                          : t.expense.scanReceipt
                    }
                    disabled={scanning || saving || (!capLocked && capStatus === 'loading')}
                    onPress={() => (capLocked ? void attach() : void scan())}
                  />
                ) : null}
              </Row>
              {Platform.OS === 'ios' && editingDate ? (
                <View>
                  <DateTimePicker
                    value={mergeDateAndTime(expenseDate, pickerTime(shownTime, openedAt))}
                    mode="datetime"
                    display="inline"
                    onChange={applyDateTime}
                  />
                  <Button label={t.common.done} onPress={() => setEditingDate(false)} />
                </View>
              ) : null}
              {!editing && !capLocked ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.expense.addPhoto}
                  disabled={saving}
                  onPress={() => void attach()}
                  hitSlop={LINK_HIT_SLOP}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                    {t.expense.addPhoto}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* What the card above does not carry — a vendor deposit and its
            sub-event on an Event group, how it was paid, who it was paid to, what
            it was paid in, where it happened — as the same kind of card, in
            single-line rows. `dense` keeps each to a 48pt line. */}
          {calm ? (
            <AddExpenseMoreToggle open={moreShown} onPress={() => setMoreOpen((open) => !open)} />
          ) : null}
          {calm && !moreShown ? null : (
            <Card padded={false} style={{ paddingHorizontal: theme.spacing.md }}>
              <DetailRows>
                {/* Event organizer (docs/event-organizer.md): a vendor deposit
                  — this expense is a part-payment, with a balance still
                  owing. The row's own control states the value and changes
                  it in the same gesture (tapping toggles it on/off), the same
                  idiom the "simplify debts" row elsewhere in the app uses;
                  the amount and due date unfold under it once it is on. First in the
                  card, directly under the amount: with a deposit the money
                  (what is still owing, and by when) comes before the rest.
                  Only on an Event group: a deposit means nothing on a personal
                  or one-on-one expense. An expense already marked as one keeps
                  the row, so it can still be turned off. */}
                {showsDepositRow(group.data?.type, originalIsDeposit) ? (
                  <View>
                    <DetailRow
                      icon="pricetag-outline"
                      tint={theme.tint.coral}
                      dense
                      label={t.eventOrganizer.depositLabel}
                      value={isDeposit ? t.eventOrganizer.depositOn : t.eventOrganizer.depositOff}
                      expanded={isDeposit}
                      onPress={() => setIsDeposit((was) => !was)}
                    />
                    {isDeposit ? (
                      <View style={{ gap: theme.spacing.xs, paddingBottom: theme.spacing.sm }}>
                        <DetailRow
                          icon="cash-outline"
                          label={t.eventOrganizer.balanceDueLabel}
                          trailing={
                            <AmountField
                              label={t.eventOrganizer.balanceDueLabel}
                              currency={currency}
                              value={balanceDueMinor ?? 0n}
                              onChange={setBalanceDueMinor}
                              size="compact"
                            />
                          }
                        />
                        <DetailRow
                          icon="calendar-outline"
                          label={t.eventOrganizer.balanceDueDateLabel}
                          value={balanceDueDate ? showDate(balanceDueDate, locale) : t.add}
                          placeholder={!balanceDueDate}
                          onPress={() => setEditingBalanceDueDate(true)}
                        />
                        {editingBalanceDueDate ? (
                          <DateTimePicker
                            value={dateFrom(balanceDueDate ?? expenseDate)}
                            mode="date"
                            display={Platform.OS === 'ios' ? 'inline' : 'default'}
                            onChange={applyBalanceDueDate}
                          />
                        ) : null}
                        {editingBalanceDueDate && Platform.OS === 'ios' ? (
                          <Button
                            label={t.common.done}
                            onPress={() => setEditingBalanceDueDate(false)}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* Event organizer (docs/event-organizer.md): which sub-event this
              spend is for — a row like the ones beside it, collapsed to its
              label until tapped. Only on an Event group whose template
              suggests any; a plain Trip/Home/Couple/Friends/Other group, or
              an Event with no template, never grows this row. */}
                {subEventRowShown ? (
                  <View>
                    <DetailRow
                      icon="sparkles-outline"
                      tint={theme.tint.mint}
                      dense
                      label={t.eventOrganizer.subEventLabel}
                      value={
                        subEventId
                          ? `${eventSubEvents.find((subEvent) => subEvent.id === subEventId)?.emoji ?? ''} ${
                              t.eventSubEvents[subEventId] ?? subEventId
                            }`.trim()
                          : t.eventOrganizer.noSubEvent
                      }
                      placeholder={!subEventId}
                      expanded={showSubEventSection}
                      onPress={() => setShowSubEventSection((was) => !was)}
                    />
                    {showSubEventSection ? (
                      <View style={{ paddingBottom: theme.spacing.sm }}>
                        <ChipRow
                          options={[
                            { value: 'none', label: t.eventOrganizer.noSubEvent },
                            ...eventSubEvents.map((subEvent) => ({
                              value: subEvent.id,
                              label: `${subEvent.emoji} ${t.eventSubEvents[subEvent.id] ?? subEvent.id}`,
                            })),
                          ]}
                          value={subEventId ?? 'none'}
                          onChange={(picked) => setSubEventId(picked === 'none' ? null : picked)}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <PaymentMethodRow
                  value={paymentMethod}
                  onPress={() => setPickingPayment(true)}
                  tinted
                  dense
                />

                {/* A rent, a subscription: the same expense again on a schedule,
                  added for everyone on its date. New expenses only. */}
                {(!GROUP_REPEAT_HIDDEN || poolDefault) && !expenseId && !fx ? (
                  <View>
                    <DetailRow
                      icon={repeat ? 'repeat' : 'repeat-outline'}
                      tint={theme.tint.mint}
                      dense
                      label={t.groupRecurring.repeat}
                      value={
                        repeat
                          ? frequencyLabel(t, repeat.frequency, repeat.interval)
                          : t.groupRecurring.never
                      }
                      placeholder={!repeat}
                      onPress={() => setPickingRepeat(true)}
                    />
                    {repeat?.frequency === Frequency.TwiceAMonth ? (
                      <View style={{ paddingBottom: theme.spacing.sm }}>
                        <DayStepper
                          label={t.personal.secondDay}
                          value={repeat.secondDay}
                          min={1}
                          max={31}
                          onChange={(secondDay) => setRepeat({ ...repeat, secondDay })}
                        />
                      </View>
                    ) : null}
                    {repeat?.frequency === Frequency.EveryNMonths ? (
                      <View style={{ paddingBottom: theme.spacing.sm }}>
                        <DayStepper
                          label={t.personal.everyNMonths}
                          value={repeat.interval}
                          min={2}
                          max={24}
                          onChange={(interval) => setRepeat({ ...repeat, interval })}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* Who outside the group the money went to: the landlord, the
                  car rental, the maid. Optional, so a faint "Add" until set. */}
                <DetailRow
                  icon="send-outline"
                  tint={theme.tint.coral}
                  dense
                  label={t.expense.payee.label}
                  value={payee ?? t.expense.payee.add}
                  placeholder={!payee}
                  onPress={() => setPickingPayee(true)}
                />

                {/* A tag, not a split: the spender will claim this back from work. */}
                <DetailRow
                  icon="briefcase-outline"
                  tint={theme.tint.sky}
                  dense
                  label={t.expense.reimbursable.row}
                  value={reimbursable ? t.expense.reimbursable.yes : t.expense.reimbursable.no}
                  placeholder={!reimbursable}
                  onPress={() => setReimbursable((on) => !on)}
                />

                {onlyMeOffered ? (
                  <Row
                    style={{
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingHorizontal: theme.spacing.md,
                      paddingVertical: theme.spacing.sm,
                    }}
                  >
                    <View style={{ flex: 1, paddingRight: theme.spacing.md }}>
                      <Text variant="body">{t.spacePrivacy.onlyMeTitle}</Text>
                      <Text variant="micro" tone="muted">
                        {t.spacePrivacy.onlyMeHint}
                      </Text>
                    </View>
                    <Toggle
                      value={onlyMe}
                      onValueChange={setOnlyMe}
                      accessibilityLabel={t.spacePrivacy.onlyMeTitle}
                    />
                  </Row>
                ) : null}

                {/* What it was paid in, as a named row rather than only as the
                pill in the header. The pill is still there and still works —
                but it is a hairline outline on a gradient beside a large
                amount, and "there is no currency selection" is what somebody
                looking for one reported. This names the field and opens the
                same sheet. */}
                <DetailRow
                  icon="globe-outline"
                  tint={theme.tint.lilac}
                  dense
                  label={t.captures.currencyLabel}
                  value={`${currencySymbol(currency)} ${currency}`}
                  onPress={() => setPickingCurrency(true)}
                />

                {/* Where it happened (A43) — optional, opt-in, never a background
                track — as the one-line row `compact` draws: a pin, the
                address, a small map thumbnail that doubles as the fold into
                the full map and the change/clear actions, the same disclosure
                every other row in this card uses. */}
                <View style={{ paddingVertical: theme.spacing.sm }}>
                  <LocationField value={location} onChange={setLocation} compact />
                </View>
              </DetailRows>
            </Card>
          )}

          {/* The one thing left that is still genuinely optional: the FX rate
            for a foreign-currency bill. This used to sit behind a "More
            details" row that, by the time category, payment method and
            location each got a row of their own above, toggled nothing —
            `CurrencyRate` already renders nothing for a same-currency bill and
            the rate card for a foreign one regardless of that toggle's state,
            so the fold had become a tap that changed nothing on screen. It is
            gone; `CurrencyRate` shows itself exactly when there is a rate to
            give. */}
          <CurrencyRate
            groupCurrency={groupCurrency}
            currency={currency}
            amount={amount}
            fx={fx}
            onFxChange={setFx}
            tripRate={tripRate}
            expenseDate={expenseDate}
            autoFetch
            onFetched={noteFetchedRate}
          />
        </StatusScrollView>

        {/* The one action, pinned. The screen is tall — keypad, scan, currency,
          description, category, split, two rosters — and Save used to sit at the
          bottom of all of it, a scroll away from wherever you were. Here it
          rides the bottom edge with the running total and headcount beside it,
          so what you are about to save is always in view, and so is the button
          that saves it. A submit error surfaces here too, next to the button
          that raised it, rather than lost up the scroll. */}
        <View
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingTop: theme.spacing.sm,
            // The bar is the last thing on the screen, so it is the one that
            // owes the navigation bar its room — and it pays it as padding, not
            // as a gap: the fill and the hairline run all the way to the bottom
            // edge behind the gesture pill or the three buttons, and Save sits a
            // clear breath above them. A bare `spacing.md` left the button
            // pressed against the system bar on any phone whose bar is drawn
            // over the app.
            paddingBottom: clearance,
            gap: theme.spacing.xs,
            borderTopWidth: 1,
            borderTopColor: theme.color.border,
            backgroundColor: theme.color.surface,
            zIndex: 10,
            elevation: 10,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          {duplicate && duplicate.id !== dupAnyway ? (
            <Animated.View entering={reduceMotion ? undefined : settleEntering()}>
              <Callout tone="warning">
                <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                  <Text variant="caption" style={{ flex: 1 }}>
                    {fill(t.expense.duplicateLine, {
                      what: description.trim(),
                      amount: format(money(amount, currency), { locale }),
                    })}
                  </Text>
                  <Button
                    label={t.expense.addAnyway}
                    variant="ghost"
                    size="sm"
                    onPress={() => setDupAnyway(duplicate.id)}
                  />
                </Row>
              </Callout>
            </Animated.View>
          ) : null}
          <Row style={{ justifyContent: 'space-between', gap: theme.spacing.lg }}>
            {calm ? (
              <AddExpenseMicButton groupId={groupId} />
            ) : (
              <View style={{ flex: 1, minWidth: 0 }}>
                <MoneyText amount={amount} currency={currency} locale={locale} variant="title" />
                <Text variant="micro" tone="muted">
                  {savePreview}
                </Text>
              </View>
            )}
            <Row
              style={
                calm
                  ? { gap: theme.spacing.md, flex: 1, minWidth: 0 }
                  : { gap: theme.spacing.md, flexGrow: 0, flexShrink: 0 }
              }
            >
              {saving ? <ActivityIndicator color={theme.color.brand} /> : null}
              {/* 46pt, not the stock 56pt `lg` button: a slimmer footer needs a
                  shorter Save to match, and the label stays one line at this
                  height on every locale this form ships in. */}
              {/* The save toast already buzzes, so the tick does not. */}
              <SaveMomentButton
                done={saveMoment.done}
                haptic={false}
                label={`${
                  namePrompted && isDeposit && !description.trim()
                    ? t.eventOrganizer.saveWithoutName
                    : editing
                      ? t.expense.saveChanges
                      : t.expense.saveExpense
                }${calm && amount > 0n ? ` · ${savePreview}` : ''}`}
                variant="brand"
                size="lg"
                style={calm ? { flex: 1, height: 44 } : { height: 52, ...theme.shadow.soft }}
                disabled={!canSave || saving}
                onPress={() => void submit()}
              />
            </Row>
          </Row>
          {/* The one reason Save cannot be tapped yet, spelled out under it —
            shown only while the button is actually blocked and no save is in
            flight. */}
          {namePrompted && isDeposit && !description.trim() && !saving ? (
            <Text variant="micro" tone="muted" accessibilityLiveRegion="polite">
              {t.eventOrganizer.vendorNamePrompt}
            </Text>
          ) : null}
          {saveHint && !saving ? (
            <Text variant="micro" tone="muted">
              {saveHint}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      {/* Travel split presets, as a sheet over the form (trip groups). Each
          gathers just its inputs, then applies canonical split params through
          the core builders — nothing new is stored. */}
      {/* Currency picker — the shared "Choose currency" sheet every currency
          choice in the app uses, so a person meets the same picker everywhere. Picking a foreign one reveals the rate card
          below the amount (CurrencyRate). */}
      {pickingCurrency ? (
        <CurrencySheet
          value={currency}
          // The group's own currencies lead the picker: its own, then every
          // one it has pinned a rate for.
          featured={[groupCurrency, ...(groupFxRates.data ?? []).map((row) => row.from)]}
          onPick={chooseCurrency}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}

      {/* What kind of expense, from the "more details" list. Picking one closes
          the sheet — one tap, one answer, which is the whole point of moving
          this off a lane of chips. "＋ New tag" swaps this sheet for the tag
          editor rather than stacking one over the other. */}
      {pickingCategory ? (
        <CategorySheet
          value={category}
          onChange={(picked, meta) => {
            setCategory(picked);
            setCategoryMeta(meta);
            // A tap of their own, so the description guess stops moving it.
            setCategoryChosen(true);
            setPickingCategory(false);
          }}
          onCreate={() => {
            setPickingCategory(false);
            setEditingTag(true);
          }}
          onClose={() => setPickingCategory(false)}
        />
      ) : null}

      {/* How it was paid — a tag on the expense, defaulting to cash. */}
      {pickingRepeat ? (
        <RepeatSheet
          value={repeat}
          fallback={NEW_GROUP_REPEAT}
          canStop
          onChange={(next) => {
            setRepeat(next);
            setPickingRepeat(false);
          }}
          onClose={() => setPickingRepeat(false)}
        />
      ) : null}

      {pickingPayment ? (
        <PaymentMethodSheet
          value={paymentMethod}
          onChange={(picked) => {
            setPaymentMethod(picked);
            setPaymentSettled(true);
            setPickingPayment(false);
          }}
          onClose={() => setPickingPayment(false)}
        />
      ) : null}

      {/* "Paid to": a field and this group's earlier payees, most-used first. */}
      <PayeeSheet
        visible={pickingPayee}
        value={payee}
        usedBefore={usedPayees}
        onChange={setPayee}
        onClose={() => setPickingPayee(false)}
      />

      {/* Make a tag on the spot, from the category sheet's "＋ New tag" row —
          and then wear it. Somebody who breaks off from tagging an expense to
          invent a tag wanted that tag on this expense; the editor used to close
          onto a row still showing the old category, with the thing they had
          just made nowhere on screen and only findable by opening the sheet
          again. Selecting it here is the rest of that one gesture. */}
      <TagEditorSheet
        open={editingTag}
        onClose={() => setEditingTag(false)}
        onCreated={(tagId, meta) => {
          setCategory(tagId);
          setCategoryMeta(meta);
          setCategoryChosen(true);
        }}
      />
      {adOffer.sheet}
    </Screen>
  );
}

export default withScenicGroup(AddExpenseScreen);
