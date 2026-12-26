'use client';

/**
 * Adding or editing an expense, with the split methods the web can express:
 * equal, exact amounts, percentages, shares and per-member adjustments, with
 * one or several payers, in any currency (with its rate), plus receipts and a
 * bill scan. Itemised splits are their own screen — editing one here would
 * flatten it, so the form says so and stays out of the way.
 *
 * Numbers never become floats on their way to the ledger: amounts are parsed
 * to minor units with @waves/core (ADR-003), and every share is previewed by
 * the same `computeShares` the server runs, so what is shown is what will be
 * written (TDR §4). The server still recomputes and owns the answer.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import {
  buildCatalog,
  computeShares,
  familyEmoji,
  familyRows,
  hasFamilies,
  headOf,
  unitsSplitParams,
  unitsFromSnapshot,
  money as coreMoney,
  guessCategory,
  serialiseSplitParams,
  toMajorString,
  type CatalogEntry,
  type CategoryMeta,
  type CurrencyCode,
  type ExpenseLocation,
  type FxRecord,
  type GroupFxRates,
  type PaymentMethod,
  type SplitParams,
  type UnitsParams,
} from '@waves/core';
import type { ExpenseVersion, Group, Member } from '@waves/api-client';

import { waves } from '@/lib/waves';
import { money as fmtMoney } from '@/lib/money';
import { catalogRows } from '@/lib/catalog';
import { editorFromVersion } from '@/lib/expenseEditor';
import { CurrencyCombobox } from '@/components/CurrencyCombobox';
import { attachReceipt, type AttachmentVisibility } from '@/lib/expenseAttachments';
import { convertedMinor, fetchFx, fxFromText, fxToText, pinnedFx } from '@/lib/expenseFx';
import { payerProblemKey, resolvePayers } from '@/lib/expensePayers';
import {
  formFromScan,
  scanHandoffKey,
  scanReceipt,
  ScanError,
  type ScanResult,
} from '@/lib/receiptScan';
import { StorageCapError } from '@/lib/upload';
import { ReceiptPicker } from '@/components/ReceiptPicker';
import { captureLocation, coordLabel, geolocationSupported, LocationFailure } from '@/lib/geo';
import { fill, plural } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { markSavedExpense, showFlash } from '@/lib/flash';
import { polishStrings } from '@/i18n-polish';
import { parseAmountText, parseSignedAmountText } from '@/lib/amount';
import { isExpenseGone } from '@/lib/expenseGone';
import { localIsoDate } from '@/lib/localDate';
import { goAfterSave } from '@/lib/navigate';
import { memberLabel } from '@/lib/memberLabel';
import { splitHint } from '@/lib/splitHint';
import { familyParamsFor } from '@/lib/families';
import { useFlagEnabled } from '@/lib/flags';
import { MapPin } from 'lucide-react';

enum SplitKind {
  Equal = 'equal',
  Exact = 'exact',
  Percent = 'percent',
  Shares = 'shares',
  Adjustment = 'adjustment',
}
const KINDS: SplitKind[] = [
  SplitKind.Equal,
  SplitKind.Exact,
  SplitKind.Percent,
  SplitKind.Shares,
  SplitKind.Adjustment,
];
const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'upi', 'credit', 'debit', 'forex'];
/** Receipts one expense may take from the browser in one go. */
const MAX_RECEIPTS = 5;
/** A scan that has not answered by now is treated as failed. */
const SCAN_TIMEOUT_MS = 60_000;

export function ExpenseForm({
  groupId,
  myProfileId,
  expenseId,
  copyFrom = null,
}: {
  groupId: string;
  myProfileId: string;
  expenseId: string | null;
  /** Start a new expense from this one (Duplicate). */
  copyFrom?: string | null;
}) {
  const router = useRouter();
  const { t, locale, language } = useStrings();
  const pl = polishStrings(language);
  const editing = Boolean(expenseId);

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [ready, setReady] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  /**
   * What kind of spend this was. Null means nobody has said and nobody has
   * guessed — the phone writes a category on almost every expense, so a web
   * client that could not set one was quietly making the charts worse for
   * everybody in the group.
   */
  const [chosenCategory, setChosenCategory] = useState<string | null>(null);
  /** True once a person has picked, which retires the guess for this expense. */
  const [categoryChosen, setCategoryChosen] = useState(false);
  const [expenseDate, setExpenseDate] = useState(() => localIsoDate());
  /** Everyone who paid. One person carries the whole bill; several each carry what they put in. */
  const [payerIds, setPayerIds] = useState<string[]>([]);
  /** What was typed against each payer when several paid; blank shares what is left. */
  const [payerTyped, setPayerTyped] = useState<Record<string, string>>({});
  const [participants, setParticipants] = useState<string[]>([]);
  // The currency this bill is in, when it is not the group's, and the rate to the group's.
  const [expenseCurrency, setExpenseCurrency] = useState<string | null>(null);
  const [fx, setFx] = useState<FxRecord | null>(null);
  const [rateText, setRateText] = useState('');
  const [rateBusy, setRateBusy] = useState(false);
  /** Bumped whenever a pending rate lookup stops being the one that matters. */
  const rateRequest = useRef(0);
  const scanInput = useRef<HTMLInputElement>(null);
  const [rateNote, setRateNote] = useState<string | null>(null);
  /** A rate from another day, offered and never applied unasked. */
  const [staleRate, setStaleRate] = useState<{ record: FxRecord; day: string } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [chosenMeta, setChosenMeta] = useState<CategoryMeta | null>(null);
  const [adjust, setAdjust] = useState<Record<string, string>>({});
  // What an edit must carry forward: the API writes null for anything left out.
  const [kept, setKept] = useState<{
    notes: string | null;
    receiptId: string | null;
    receiptShareUrl: string | null;
  }>({ notes: null, receiptId: null, receiptShareUrl: null });
  const [lastExpense, setLastExpense] = useState<ExpenseVersion | null>(null);
  const [lastNote, setLastNote] = useState<string | null>(null);
  // Receipts: chosen here, uploaded once the expense exists.
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
  const [receiptVisibility, setReceiptVisibility] = useState<AttachmentVisibility>('group');
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [kind, setKind] = useState<SplitKind>(SplitKind.Equal);
  // Per-member raw text, kept as typed; parsed only when building the params.
  const [exact, setExact] = useState<Record<string, string>>({});
  const [percent, setPercent] = useState<Record<string, string>>({});
  const [weights, setWeights] = useState<Record<string, string>>({});
  // Families (units split). `snapshot` is the composition a saved by-family bill
  // was written with: an edit keeps it until the people or the method change,
  // so moving a member between families later never rewrites an old bill.
  const familiesOn = useFlagEnabled('group_units');
  const [snapshot, setSnapshot] = useState<UnitsParams | null>(null);
  const [splitTouched, setSplitTouched] = useState(false);
  const [familyBySize, setFamilyBySize] = useState(false);
  const [payerFamily, setPayerFamily] = useState<string | null>(null);
  const [lens, setLens] = useState<boolean | null>(null);

  /** "Work expense (to claim)": a tag, never part of the split. */
  const [reimbursable, setReimbursable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Edit only: another tab deleted this expense while the form was open.
  const [gone, setGone] = useState(false);

  /**
   * The id this expense will be written under: the one being edited, or one
   * minted here for a new one.
   *
   * The server seeds its remainder rotation with the expense's id, so a
   * preview that does not know the id cannot say who absorbs the odd paisa —
   * and `expectedShares`, which is compared exactly, would be claiming
   * something the server was free to decide differently. That is a 409 on a
   * bill that is perfectly correct; ₹100 between three people is enough to hit
   * it. Minting the id here settles both: the preview is the ledger's answer,
   * and the claim can be made honestly.
   *
   * Supplying an id costs nothing. The write path takes `body.expenseId ??
   * crypto.randomUUID()`, and the create-or-edit label it derives from the
   * presence of one is only ever recorded for agent callers — a browser
   * session has no agent client id. `editing` stays tied to the *prop*, which
   * is what actually says whether this is an edit.
   */
  const [mintedExpenseId] = useState(() => crypto.randomUUID());
  const targetExpenseId = expenseId ?? mintedExpenseId;

  // Where the spend happened (A43). Optional and opt-in: null until the person
  // clicks "Add location" and the browser grants it. Coordinates only on the web
  // (no on-device reverse-geocode — see lib/geo).
  const [location, setLocation] = useState<ExpenseLocation | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locFailure, setLocFailure] = useState<LocationFailure | null>(null);
  // `navigator` does not exist during SSR, so reading it at render would make the
  // server (no panel) and the first client render (panel) disagree — a hydration
  // mismatch. useSyncExternalStore gives React a distinct server snapshot
  // (false) and client snapshot, so hydration matches and the panel appears
  // afterward on a browser that can locate. Support does not change at runtime,
  // so the subscription is a no-op.
  const canGeo = useSyncExternalStore(
    () => () => {},
    () => geolocationSupported,
    () => false,
  );

  const addLocation = useCallback(async () => {
    setLocFailure(null);
    setLocBusy(true);
    try {
      const result = await captureLocation();
      if (result.ok) setLocation(result.location);
      else if (result.why !== LocationFailure.Unsupported) setLocFailure(result.why);
    } finally {
      setLocBusy(false);
    }
  }, []);

  /**
   * What the expense is filed under: their choice if they made one, otherwise a
   * guess from what they typed — the same keywords and the same tie-breaking
   * the phone uses, so "Uber to the airport" is Travel on both.
   *
   * Derived rather than stored. Writing a guess into state from an effect makes
   * the description and the category two facts that can disagree for a render,
   * and the one that loses is whichever the person just did.
   */
  const category = useMemo(
    () => (categoryChosen ? chosenCategory : guessCategory(description)),
    [categoryChosen, chosenCategory, description],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [g, m, existing, source, tags, recent] = await Promise.all([
          waves.group(groupId),
          waves.members(groupId),
          expenseId ? waves.expense(expenseId) : Promise.resolve(null),
          !expenseId && copyFrom ? waves.expense(copyFrom) : Promise.resolve(null),
          // The pickers fall back to the built-ins for a guest or a failed read.
          waves.categoryTags().catch(() => []),
          waves.expenses(groupId).catch(() => null),
        ]);
        if (!active) return;
        setGroup(g);
        setMembers(m);

        setCatalog(
          buildCatalog(catalogRows(tags), (id) => t.categories[id]).visible as CatalogEntry[],
        );
        setLastExpense(
          (recent ?? [])
            .filter((row) => row.deleted_at === null && row.currentVersion)
            .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]?.currentVersion ?? null,
        );

        // Edit loads the expense itself; Duplicate loads another one as a starting point.
        const version = (existing ?? source)?.currentVersion ?? null;
        if (version) {
          const currency = version.currency as CurrencyCode;
          const split = editorFromVersion(version);
          if (!split) {
            setUnsupported(true);
            return;
          }
          if (editing) {
            setKept({
              notes: version.notes ?? null,
              receiptId: version.receipt_id ?? null,
              receiptShareUrl: version.receipt_share_url ?? null,
            });
          }
          setDescription(version.description);
          setAmountText(toMajorString(coreMoney(BigInt(version.amount), currency)));
          setExpenseDate(editing ? version.expense_date : localIsoDate());
          setPayerIds(version.payers.map((row) => row.member_id));
          // Several payers keep exactly what was recorded; a lone payer carries the whole bill.
          setPayerTyped(
            version.payers.length > 1
              ? Object.fromEntries(
                  version.payers.map((row) => [
                    row.member_id,
                    toMajorString(coreMoney(BigInt(row.amount), currency)),
                  ]),
                )
              : {},
          );
          setParticipants(version.shares.map((s) => s.member_id));
          setLocation(version.location ?? null);
          setReimbursable(version.reimbursable === true);
          setPaymentMethod((version.payment_method as PaymentMethod | null | undefined) ?? null);
          if (currency !== g?.default_currency) {
            setExpenseCurrency(currency);
            if (version.fx) {
              setFx(version.fx);
              setRateText(fxToText(version.fx));
            }
          }
          // An expense already carries whatever whoever filed it decided, and
          // that stands: an edit must not let the guesser re-file it.
          setChosenCategory(version.category ?? null);
          setChosenMeta(version.category_meta ?? null);
          setCategoryChosen(true);
          setKind(split.kind as SplitKind);
          setExact(split.exact);
          setPercent(split.percent);
          setWeights(split.weights);
          setAdjust(split.adjust);
          setSnapshot(split.snapshot);
          setFamilyBySize(split.familyBySize);
        } else {
          setParticipants(m.map((member) => member.id));
          const mine = m.find((member) => member.profile_id === myProfileId)?.id;
          setPayerIds(mine ? [mine] : []);
        }
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.expenseForm.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    editing,
    groupId,
    expenseId,
    copyFrom,
    myProfileId,
    t.categories,
    t.errors.couldNotLoad,
    t.errors.offline,
  ]);

  const groupCurrency = (group?.default_currency ?? 'INR') as CurrencyCode;
  const currency = (expenseCurrency ?? groupCurrency) as CurrencyCode;
  const foreign = currency !== groupCurrency;
  const groupRates = (group?.fx_rates ?? null) as GroupFxRates | null;

  const amount = useMemo(() => {
    return parseAmountText(amountText, currency);
  }, [amountText, currency]);

  // Your own row says "You", whatever name the profile carries (often the
  // server's "Guest" placeholder).
  const who = useCallback(
    (member: Member) => memberLabel(member, myProfileId, t.add.you),
    [myProfileId, t.add.you],
  );

  const units = group?.units ?? null;
  const familiesAvail = familiesOn && hasFamilies(units);
  const showLens = familiesAvail || snapshot !== null;
  // An adjustment is per person, so it has no by-family form.
  const byFamily =
    showLens &&
    kind !== SplitKind.Adjustment &&
    (lens ?? (snapshot !== null || (!editing && familiesAvail)));

  const editorUnits =
    snapshot && !splitTouched
      ? unitsFromSnapshot(snapshot, units, (id) => {
          const member = members.find((row) => row.id === id);
          return member ? who(member) : t.join.someone;
        })
      : units;

  const params = useMemo<SplitParams | null>(() => {
    if (participants.length === 0) return null;
    try {
      if (byFamily && snapshot && !splitTouched) return snapshot;
      if (byFamily)
        return familyParamsFor({
          units,
          participants,
          kind,
          bySize: familyBySize,
          currency,
          exact,
          percent,
          weights,
        });
      const ids = participants;
      switch (kind) {
        case SplitKind.Equal:
          return { kind: 'equal' };
        case SplitKind.Exact: {
          const amounts: Record<string, bigint> = {};
          for (const id of ids) {
            amounts[id] = parseAmountText(exact[id] ?? '', currency) ?? 0n;
          }
          return { kind: 'exact', amounts };
        }
        case SplitKind.Percent: {
          const basisPoints: Record<string, number> = {};
          for (const id of ids) {
            const raw = percent[id]?.trim() || '0';
            if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
            const value = Number.parseFloat(raw);
            basisPoints[id] = Math.round(value * 100);
          }
          return { kind: 'percent', basisPoints };
        }
        case SplitKind.Adjustment: {
          const adjustments: Record<string, bigint> = {};
          for (const id of ids) {
            const value = parseSignedAmountText(adjust[id] ?? '', currency);
            if (value === null) return null;
            adjustments[id] = value;
          }
          return { kind: 'adjustment', adjustments };
        }
        case SplitKind.Shares: {
          const w: Record<string, number> = {};
          for (const id of ids) {
            const raw = weights[id]?.trim() || '1';
            if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
            const value = Number(raw);
            w[id] = value;
          }
          return { kind: 'shares', weights: w };
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [
    kind,
    byFamily,
    familyBySize,
    snapshot,
    splitTouched,
    units,
    participants,
    exact,
    percent,
    weights,
    adjust,
    currency,
  ]);

  // The same computation the server runs — a preview only where it is valid.
  const preview = useMemo(() => {
    if (!amount || amount <= 0n || !params) return null;
    try {
      return computeShares({
        amount,
        currency,
        params,
        participants,
        seed: targetExpenseId,
      });
    } catch {
      return null;
    }
  }, [amount, currency, params, participants, targetExpenseId]);

  /** Who paid what, by core's rules: typed figures stand, the rest share what is left. */
  const resolved = useMemo(
    () =>
      amount && amount > 0n
        ? resolvePayers({
            amount,
            selected: payerIds,
            typed: payerTyped,
            currency,
            seed: targetExpenseId,
          })
        : null,
    [amount, payerIds, payerTyped, currency, targetExpenseId],
  );

  const togglePayer = useCallback((memberId: string) => {
    setPayerFamily(null);
    setPayerIds((current) =>
      current.includes(memberId) ? current.filter((id) => id !== memberId) : [...current, memberId],
    );
  }, []);

  /** The rate to the group's currency, as of the bill's day. A stale one is offered, never applied. */
  const getRate = useCallback(
    async (code: string, day: string) => {
      const request = ++rateRequest.current;
      setRateBusy(true);
      setRateNote(null);
      setStaleRate(null);
      const result = await fetchFx(code, groupCurrency, day);
      // The person moved on (another currency, or typed a rate): this answer is for something else.
      if (request !== rateRequest.current) return;
      setRateBusy(false);
      if (result.kind === 'fresh') {
        setFx(result.record);
        setRateText(fxToText(result.record));
      } else if (result.kind === 'stale') {
        setStaleRate({ record: result.record, day: result.day });
      } else {
        setRateNote(t.parity.rateUnavailable);
      }
    },
    [groupCurrency, t.parity.rateUnavailable],
  );

  const pickCurrency = useCallback(
    async (code: string, day: string) => {
      rateRequest.current += 1;
      setRateBusy(false);
      setRateNote(null);
      setStaleRate(null);
      if (code === groupCurrency) {
        setExpenseCurrency(null);
        setFx(null);
        setRateText('');
        return;
      }
      setExpenseCurrency(code);
      const pinned = pinnedFx(groupRates, code, groupCurrency);
      setFx(pinned);
      setRateText(pinned ? fxToText(pinned) : '');
      if (!pinned) await getRate(code, day);
    },
    [groupCurrency, groupRates, getRate],
  );

  const runScan = useCallback(
    async (file: File) => {
      setScanBusy(true);
      setScanNote(null);
      try {
        // A stalled upload (a blocked cross-origin PUT can leave the request
        // hanging) must still end, or "Reading the bill…" never clears.
        const result = await Promise.race([
          scanReceipt({ groupId, file, currency }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Scan timed out')), SCAN_TIMEOUT_MS),
          ),
        ]);
        const filled = formFromScan(result.parsed, currency);
        const day = filled.date ?? expenseDate;
        setScan(result);
        setAmountText(filled.amountText);
        if (filled.description && !description.trim()) setDescription(filled.description);
        if (filled.date) setExpenseDate(filled.date);
        if (filled.currency !== currency) await pickCurrency(filled.currency, day);
        setScanNote(result.status === 'needs_review' ? t.parity.scanReview : t.parity.scanDone);
      } catch (caught) {
        setScanNote(
          caught instanceof ScanError && caught.code === 'SCAN_QUOTA_REACHED'
            ? t.parity.scanQuota
            : t.parity.scanFailed,
        );
      } finally {
        setScanBusy(false);
      }
    },
    [groupId, currency, expenseDate, description, pickCurrency, t.parity],
  );

  /** Copy the split (people, method, figures, payers) of the group's latest expense. */
  const copyLastSplit = useCallback(() => {
    const version = lastExpense;
    const split = version ? editorFromVersion(version) : null;
    if (!version || !split || version.currency !== currency) {
      setLastNote(t.parity.sameAsLastNone);
      return;
    }
    setLastNote(null);
    // A by-family bill keeps the composition it was written with, untouched.
    setSplitTouched(split.snapshot === null);
    setSnapshot(split.snapshot);
    setLens(null);
    setParticipants(version.shares.map((row) => row.member_id));
    setKind(split.kind as SplitKind);
    setExact(split.exact);
    setPercent(split.percent);
    setWeights(split.weights);
    setAdjust(split.adjust);
    setFamilyBySize(split.familyBySize);
  }, [lastExpense, currency, t.parity.sameAsLastNone]);

  const categoryMeta = useMemo<CategoryMeta | null>(() => {
    if (!category) return null;
    const entry = catalog?.find((row) => row.key === category);
    if (entry)
      return entry.custom ? { label: entry.label, icon: entry.icon, tint: entry.tint } : null;
    return categoryChosen ? chosenMeta : null;
  }, [category, catalog, categoryChosen, chosenMeta]);

  const toggleFamily = useCallback((ids: readonly string[]) => {
    setSplitTouched(true);
    setParticipants((current) =>
      ids.every((id) => current.includes(id))
        ? current.filter((id) => !ids.includes(id))
        : [...current, ...ids.filter((id) => !current.includes(id))],
    );
  }, []);

  const toggle = useCallback((memberId: string) => {
    setSplitTouched(true);
    setParticipants((current) =>
      current.includes(memberId)
        ? current.filter((item) => item !== memberId)
        : [...current, memberId],
    );
  }, []);

  const save = useCallback(async () => {
    if (!amount || amount <= 0n || !resolved || resolved.problem || !params || !preview) return;
    if (foreign && !fx) return;
    setError(null);
    setSaving(true);
    try {
      if (editing && isExpenseGone(await waves.expense(targetExpenseId))) {
        setGone(true);
        setSaving(false);
        return;
      }
      await waves.writeExpense({
        groupId,
        expenseId: targetExpenseId,
        description: description.trim() || t.add.defaultDescription,
        expenseDate,
        currency,
        amount,
        splitParams: serialiseSplitParams(params),
        participants,
        payers: Object.fromEntries([...resolved.payers].filter(([, paid]) => paid > 0n)),
        expectedShares: Object.fromEntries(preview),
        category,
        categoryMeta,
        location,
        reimbursable,
        paymentMethod,
        fx: foreign ? fx : null,
        notes: kept.notes,
        receiptShareUrl: kept.receiptShareUrl,
        receiptId: scan ? scan.receiptId : kept.receiptId,
        clientMutationId: crypto.randomUUID(),
      });
      // The expense exists now, so receipts can hang off it. The money is saved
      // whatever happens here: a failed upload is said, not retried silently.
      let failed = 0;
      for (const file of receiptFiles) {
        try {
          await attachReceipt({
            groupId,
            expenseId: targetExpenseId,
            file,
            visibility: receiptVisibility,
          });
        } catch (caught) {
          failed += 1;
          if (caught instanceof StorageCapError) break;
        }
      }
      if (failed > 0) {
        showFlash({ message: fill(t.parity.receiptPartial, { n: String(failed) }) });
      } else {
        showFlash({ message: pl.expenseSaved });
      }
      markSavedExpense(targetExpenseId);
      goAfterSave(router, `/g/${groupId}`);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.expenseForm.submit', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
          signedOut: t.errors.signedOut,
        }),
      );
      setSaving(false);
    }
  }, [
    editing,
    amount,
    resolved,
    foreign,
    fx,
    scan,
    kept,
    receiptFiles,
    receiptVisibility,
    paymentMethod,
    categoryMeta,
    params,
    preview,
    groupId,
    targetExpenseId,
    description,
    expenseDate,
    currency,
    category,
    participants,
    location,
    reimbursable,
    router,
    t.add.defaultDescription,
    t.parity,
    pl.expenseSaved,
    t.errors.couldNotSave,
    t.errors.offline,
    t.errors.signedOut,
  ]);

  // An offline message that outlives the outage tells somebody to fix what is
  // already fixed.
  useEffect(() => {
    const back = () => setError((current) => (current === t.errors.offline ? null : current));
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [t.errors.offline]);

  if (!ready || !group) {
    return (
      <div className="app-body">
        <div className="app-main">
          {error ? (
            <p role="alert" className="error">
              {error}
            </p>
          ) : (
            <p className="muted">{t.group.loading}</p>
          )}
        </div>
        <aside className="detail" />
      </div>
    );
  }

  if (unsupported) {
    return (
      <div className="app-body">
        <div className="app-main">
          <div className="panel">
            <h2>{t.add.editTitle}</h2>
            <p className="muted">{t.add.cannotEditSplit}</p>
            <button type="button" className="btn soft" onClick={() => router.back()}>
              {t.add.cancel}
            </button>
          </div>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  const canSave = Boolean(
    amount &&
    amount > 0n &&
    resolved &&
    !resolved.problem &&
    participants.length > 0 &&
    preview &&
    (!foreign || fx),
  );
  const invalid = Boolean(amount && amount > 0n && participants.length > 0 && !preview);

  const badAmount = amountText.trim() !== '' && amount === null;

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <div>
            <h1>{editing ? t.add.editTitle : t.add.title}</h1>
            <div className="sub">
              {group.cover_emoji ? `${group.cover_emoji} ` : ''}
              {group.name?.trim() || t.group.yourGroup}
            </div>
          </div>
        </div>

        <section className="panel">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.add.whatWasIt}
            aria-label={t.add.whatWasIt}
          />
          <input
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            inputMode="decimal"
            placeholder={fill(t.add.howMuch, { currency })}
            aria-label={fill(t.add.amountIn, { currency })}
            aria-invalid={badAmount || undefined}
            aria-describedby={badAmount ? 'expense-amount-error' : undefined}
            style={{ marginTop: 6 }}
          />
          {badAmount ? (
            <p role="alert" id="expense-amount-error" className="error">
              {t.add.notAnAmount}
            </p>
          ) : null}
          <div className="field" style={{ marginTop: 10 }}>
            <span className="field-label">{t.parity.currencyLabel}</span>
            <CurrencyCombobox
              value={currency}
              label={t.parity.currencyLabel}
              groupCurrency={groupCurrency}
              pinned={Object.keys(groupRates ?? {})}
              onChange={(code) => void pickCurrency(code, expenseDate)}
            />
          </div>
          {foreign ? (
            <div role="group" aria-label={fill(t.parity.rateUnit, { to: groupCurrency })}>
              <label className="split-input">
                <span className="grow">{fill(t.parity.rateLabel, { from: currency })}</span>
                <input
                  value={rateText}
                  inputMode="decimal"
                  aria-describedby="fx-hint"
                  onChange={(event) => {
                    rateRequest.current += 1;
                    setRateBusy(false);
                    setRateText(event.target.value);
                    setFx(fxFromText(event.target.value, currency, groupCurrency));
                  }}
                />
                <span className="unit">{groupCurrency}</span>
              </label>
              <div className="people" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="btn soft"
                  disabled={rateBusy}
                  onClick={() => void getRate(currency, expenseDate)}
                >
                  {rateBusy ? t.parity.rateFetching : t.parity.rateToday}
                </button>
              </div>
              {staleRate ? (
                <p className="muted">
                  {fill(t.parity.rateStale, { date: staleRate.day })}{' '}
                  <button
                    type="button"
                    className="btn soft"
                    onClick={() => {
                      setFx(staleRate.record);
                      setRateText(fxToText(staleRate.record));
                      setStaleRate(null);
                    }}
                  >
                    {t.parity.rateUse}
                  </button>
                </p>
              ) : null}
              <p id="fx-hint" className={fx ? 'faint' : 'error'} role={fx ? undefined : 'alert'}>
                {fx
                  ? amount && amount > 0n
                    ? fill(t.parity.converted, {
                        amount: fmtMoney(
                          convertedMinor(amount, currency, fx),
                          groupCurrency,
                          locale,
                        ),
                        group: groupCurrency,
                      })
                    : fx.source === 'manual'
                      ? t.parity.rateTyped
                      : t.parity.rateGroup
                  : rateText.trim()
                    ? t.parity.rateInvalid
                    : fill(t.parity.rateNeeded, { currency })}
              </p>
              {rateNote ? <p className="muted">{rateNote}</p> : null}
            </div>
          ) : null}
          <div
            className="people"
            role="group"
            aria-label={t.parity.paymentLabel}
            style={{ marginTop: 10 }}
          >
            <span className="faint">{t.parity.paymentLabel}</span>
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                className="chip"
                aria-pressed={paymentMethod === method}
                onClick={() => setPaymentMethod(paymentMethod === method ? null : method)}
              >
                {
                  t.parity[
                    `payment${method[0]!.toUpperCase()}${method.slice(1)}` as
                      | 'paymentCash'
                      | 'paymentUpi'
                      | 'paymentCredit'
                      | 'paymentDebit'
                      | 'paymentForex'
                  ]
                }
              </button>
            ))}
          </div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 10,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={reimbursable}
              onChange={(event) => setReimbursable(event.target.checked)}
            />
            <span>{t.add.workExpense}</span>
          </label>
        </section>

        {/* What kind of spend. Ten, not fifty — the same ten the phone offers,
            from @waves/core, so a chart drawn from both never has to reconcile
            two vocabularies. The guess from the description is a suggestion
            that stops the moment somebody picks for themselves. */}
        <section className="panel">
          <div className="panel-head">
            <h2>{t.add.categoryLabel}</h2>
          </div>
          <div className="people" role="group" aria-label={t.add.categoryLabel}>
            {(catalog ?? []).map((option) => (
              <button
                key={option.key}
                type="button"
                className="chip"
                aria-pressed={category === option.key}
                onClick={() => {
                  setCategoryChosen(true);
                  // Tapping your own choice again clears it: "none of these"
                  // is a real answer and there is nowhere else to say it. The
                  // test is against the *choice*, not `category` — that also
                  // holds the guess, so tapping the category "Uber" already
                  // suggested would have read as unpicking it and saved none.
                  setChosenCategory(
                    categoryChosen && chosenCategory === option.key ? null : option.key,
                  );
                  setChosenMeta(null);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Link className="faint" href="/settings/categories">
            {t.parity.manageCategories}
          </Link>
        </section>

        {/* Receipts: chosen here, uploaded when the expense is saved. */}
        <section className="panel">
          <div className="panel-head">
            <h2>{t.parity.receiptsTitle}</h2>
          </div>
          <ReceiptPicker
            files={receiptFiles}
            onChange={setReceiptFiles}
            visibility={receiptVisibility}
            onVisibility={setReceiptVisibility}
            max={MAX_RECEIPTS}
          >
            <button
              type="button"
              className="btn soft"
              disabled={scanBusy}
              onClick={() => scanInput.current?.click()}
            >
              {scanBusy ? t.parity.scanning : t.parity.scan}
            </button>
            <input
              ref={scanInput}
              type="file"
              accept="image/*"
              hidden
              data-testid="scan-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void runScan(file);
              }}
            />
          </ReceiptPicker>
          {scanNote ? (
            <p className="muted" role="status">
              {scanNote}
            </p>
          ) : null}
          {scan && scan.parsed.currency === groupCurrency ? (
            <Link
              className="chip"
              href={`/g/${groupId}/itemize`}
              onClick={() => {
                try {
                  sessionStorage.setItem(scanHandoffKey(groupId), JSON.stringify(scan.parsed));
                } catch {
                  // The itemiser then simply starts empty.
                }
              }}
            >
              {t.parity.scanItemize}
            </Link>
          ) : null}
        </section>

        {/* Where it happened (A43) — optional, opt-in, coordinates only on the
            web (no on-device reverse-geocode). Absent when the browser has no
            geolocation at all. */}
        {canGeo ? (
          <section className="panel">
            <div className="panel-head">
              <h2>{t.location.label}</h2>
            </div>
            {location ? (
              <div className="row" style={{ alignItems: 'center', gap: 8 }}>
                <MapPin size={18} strokeWidth={1.75} aria-hidden />
                <span style={{ flex: 1 }}>{location.name?.trim() || coordLabel(location)}</span>
                <button
                  type="button"
                  className="btn soft"
                  onClick={() => setLocation(null)}
                  aria-label={t.location.remove}
                >
                  {t.location.remove}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn soft"
                onClick={() => void addLocation()}
                disabled={locBusy}
              >
                {locBusy ? t.location.adding : t.location.add}
              </button>
            )}
            {locFailure === LocationFailure.Denied ? (
              <p className="muted" style={{ marginTop: 6 }}>
                {t.location.blocked}
              </p>
            ) : locFailure === LocationFailure.Unavailable ? (
              <p className="muted" style={{ marginTop: 6 }}>
                {t.location.unavailable}
              </p>
            ) : null}
          </section>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <h2>{t.add.whoPaid}</h2>
          </div>
          <p className="faint">{t.parity.payersHint}</p>
          {payerFamily && units?.[payerFamily] ? <p>{units[payerFamily].name}</p> : null}
          <div className="people" role="group" aria-label={t.add.whoPaid}>
            {familiesAvail
              ? Object.entries(units ?? {}).map(([id, unit]) => {
                  const head = headOf(unit);
                  if (!head || !members.some((member) => member.id === head)) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="chip"
                      aria-pressed={payerFamily === id && payerIds.length === 1}
                      onClick={() => {
                        setPayerIds([head]);
                        setPayerFamily(id);
                      }}
                    >
                      {unit.name}
                    </button>
                  );
                })
              : null}
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                className="chip"
                aria-pressed={payerIds.includes(member.id)}
                onClick={() => togglePayer(member.id)}
              >
                {who(member)}
              </button>
            ))}
          </div>
          {payerIds.length > 1 ? (
            <div className="list" style={{ marginTop: 12 }}>
              {payerIds.map((id) => {
                const member = members.find((row) => row.id === id);
                const name = member ? who(member) : id;
                return (
                  <div key={id} className="split-input">
                    <span className="grow">{name}</span>
                    <input
                      value={payerTyped[id] ?? ''}
                      inputMode="decimal"
                      placeholder={
                        resolved?.payers.has(id)
                          ? toMajorString(coreMoney(resolved.payers.get(id) ?? 0n, currency))
                          : ''
                      }
                      aria-label={fill(t.parity.payerAmount, { name })}
                      onChange={(event) =>
                        setPayerTyped((current) => ({ ...current, [id]: event.target.value }))
                      }
                    />
                    <span className="unit">{currency}</span>
                  </div>
                );
              })}
              <div className="people">
                <button type="button" className="btn soft" onClick={() => setPayerTyped({})}>
                  {t.parity.payersEvenly}
                </button>
              </div>
            </div>
          ) : null}
          {resolved?.problem && payerIds.length > 0 ? (
            <p className="error" role="alert">
              {(() => {
                const key = payerProblemKey(resolved.problem, resolved.unreadable);
                const gap = fmtMoney(
                  resolved.problem.delta < 0n ? -resolved.problem.delta : resolved.problem.delta,
                  currency,
                  locale,
                );
                return key === 'short'
                  ? fill(t.parity.payersShort, { amount: gap })
                  : key === 'over'
                    ? fill(t.parity.payersOver, { amount: gap })
                    : key === 'unreadable'
                      ? t.add.notAnAmount
                      : t.parity.payersNegative;
              })()}
            </p>
          ) : null}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t.add.splitMethod}</h2>
          </div>
          <div
            className="people"
            role="group"
            aria-label={t.add.splitMethod}
            style={{ marginBottom: 12 }}
          >
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                className="chip"
                aria-pressed={kind === k}
                onClick={() => {
                  if (k !== kind) setSplitTouched(true);
                  setKind(k);
                }}
              >
                {t.expense.splitKind[k]}
              </button>
            ))}
            {/* Itemising is a different shape of work — a list you build and
                then assign, rather than an amount you divide — so it is its own
                screen rather than a fifth method here. Offered beside the
                methods because this row is where somebody looking for it
                looks. */}
            <Link className="chip" href={`/g/${groupId}/itemize`}>
              {t.expense.splitKind.itemized}
            </Link>
          </div>

          {showLens ? (
            <div className="people" style={{ marginBottom: 12 }}>
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  className="chip"
                  aria-pressed={byFamily === value}
                  onClick={() => {
                    if (value !== byFamily) setSplitTouched(true);
                    setLens(value);
                  }}
                >
                  {value ? t.families.splitFamilies : t.families.splitPeople}
                </button>
              ))}
            </div>
          ) : null}

          {byFamily && kind === SplitKind.Equal ? (
            <div
              className="people"
              role="group"
              aria-label={t.families.eachFamilyPays}
              style={{ marginBottom: 12 }}
            >
              <span>{t.families.eachFamilyPays}</span>
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  className="chip"
                  aria-pressed={familyBySize === value}
                  onClick={() => {
                    setFamilyBySize(value);
                    setSplitTouched(true);
                  }}
                >
                  {value ? t.families.bySize : t.families.same}
                </button>
              ))}
            </div>
          ) : null}
          {byFamily ? (
            <div className="list" role="group" aria-label={t.add.splitBetween}>
              {(() => {
                const { families, onTheirOwn } = familyRows(editorUnits, members);
                const chip = (member: Member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="chip"
                    aria-pressed={participants.includes(member.id)}
                    onClick={() => toggle(member.id)}
                  >
                    {who(member)}
                    {Object.values(editorUnits ?? {}).some(
                      (unit) => unit.weights?.[member.id] === 0.5,
                    )
                      ? ' ½'
                      : ''}
                  </button>
                );
                return (
                  <>
                    {families
                      .filter((family) => family.members.length > 0)
                      .map((family) => {
                        const ids = family.members.map((member) => member.id);
                        const total = preview
                          ? ids.reduce((sum, id) => sum + (preview.get(id) ?? 0n), 0n)
                          : null;
                        return (
                          <div key={family.id}>
                            <div className="item" style={{ cursor: 'default' }}>
                              <button
                                type="button"
                                className="chip"
                                aria-pressed={ids.every((id) => participants.includes(id))}
                                onClick={() => toggleFamily(ids)}
                              >
                                {familyEmoji(ids.length)} {family.unit.name}
                              </button>
                              <span className="grow faint">
                                {plural(locale, ids.length, t.group.peopleCount)}
                              </span>
                              {total !== null && total > 0n ? (
                                <span className="amount">{fmtMoney(total, currency, locale)}</span>
                              ) : null}
                            </div>
                            <div className="people" style={{ paddingInlineStart: 16 }}>
                              {family.members.map(chip)}
                            </div>
                          </div>
                        );
                      })}
                    {onTheirOwn.length > 0 ? (
                      <div>
                        <p className="faint">{t.families.onTheirOwn}</p>
                        <div className="people">{onTheirOwn.map(chip)}</div>
                      </div>
                    ) : null}
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="people" role="group" aria-label={t.add.splitBetween}>
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className="chip"
                  aria-pressed={participants.includes(member.id)}
                  onClick={() => toggle(member.id)}
                >
                  {who(member)}
                </button>
              ))}
            </div>
          )}

          {kind === SplitKind.Adjustment ? (
            <p className="faint" style={{ marginTop: 10 }}>
              {t.parity.adjustNote}
            </p>
          ) : null}
          {kind !== SplitKind.Equal ? (
            <div className="list" style={{ marginTop: 12 }}>
              {(byFamily
                ? Object.keys(
                    (snapshot && !splitTouched ? snapshot : unitsSplitParams(units, participants))
                      .units,
                  )
                : participants
              ).map((id) => {
                const member = members.find((m) => m.id === id);
                const value =
                  kind === SplitKind.Exact
                    ? (exact[id] ?? '')
                    : kind === SplitKind.Percent
                      ? (percent[id] ?? '')
                      : kind === SplitKind.Adjustment
                        ? (adjust[id] ?? '')
                        : (weights[id] ?? '1');
                const setter =
                  kind === SplitKind.Exact
                    ? setExact
                    : kind === SplitKind.Percent
                      ? setPercent
                      : kind === SplitKind.Adjustment
                        ? setAdjust
                        : setWeights;
                return (
                  <div key={id} className="split-input">
                    <span className="grow">
                      {byFamily && units?.[id] ? units[id].name : member ? who(member) : id}
                    </span>
                    <input
                      value={value}
                      inputMode={
                        kind === SplitKind.Shares
                          ? 'numeric'
                          : kind === SplitKind.Adjustment
                            ? 'text'
                            : 'decimal'
                      }
                      onChange={(e) => {
                        setSplitTouched(true);
                        setter((cur) => ({ ...cur, [id]: e.target.value }));
                      }}
                      aria-label={
                        kind === SplitKind.Adjustment
                          ? fill(t.parity.adjustFor, { name: member ? who(member) : id })
                          : byFamily && units?.[id]
                            ? units[id].name
                            : member
                              ? who(member)
                              : id
                      }
                    />
                    <span className="unit">
                      {kind === SplitKind.Exact || kind === SplitKind.Adjustment
                        ? currency
                        : kind === SplitKind.Percent
                          ? '%'
                          : '×'}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="faint" style={{ marginTop: 10 }}>
              {byFamily ? t.families.byFamilyNote : t.add.splitEquallyNote}
            </p>
          )}

          {invalid ? (
            <p role="alert" className="error" style={{ marginTop: 8 }}>
              {t.add.invalidSplit}
            </p>
          ) : null}
          {!editing ? (
            <div className="people" style={{ marginTop: 10 }}>
              <button type="button" className="btn soft" onClick={copyLastSplit}>
                {t.parity.sameAsLast}
              </button>
              <Link className="chip" href={`/g/${groupId}/recurring/edit`}>
                {t.parity.repeat}
              </Link>
            </div>
          ) : null}
          {lastNote ? (
            <p className="muted" role="status">
              {lastNote}
            </p>
          ) : null}
        </section>

        {error ? (
          <p role="alert" className="error">
            {error}
            {error === t.errors.signedOut ? (
              <>
                {' '}
                <a href={window.location.href} target="_blank" rel="noreferrer">
                  {t.errors.signIn}
                </a>
              </>
            ) : null}
          </p>
        ) : null}
        {gone ? (
          <p role="alert" className="error">
            {t.errors.expenseDeleted}{' '}
            <button
              type="button"
              className="btn soft"
              onClick={() => {
                void waves
                  .restoreExpense(targetExpenseId)
                  .then(() => setGone(false))
                  .catch(() => setError(t.errors.couldNotSave));
              }}
            >
              {t.expense.restore}
            </button>
          </p>
        ) : null}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn brand"
            onClick={() => void save()}
            disabled={!canSave || saving}
          >
            {saving ? t.add.saving : t.add.save}
          </button>
          <button type="button" className="btn soft" onClick={() => router.back()}>
            {t.add.cancel}
          </button>
        </div>
      </div>

      <aside className="detail">
        <div className="panel-head">
          <h2>{t.add.splitBetween}</h2>
        </div>
        {preview ? (
          <div className="list">
            {[...preview].map(([memberId, share]) => {
              const member = members.find((m) => m.id === memberId);
              return (
                <div key={memberId} className="detail-field">
                  <span className="v" style={{ fontWeight: 500 }}>
                    {member ? who(member) : memberId}
                  </span>
                  <span className="amount">{fmtMoney(share, currency, locale)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="detail-empty">{splitHint(kind === SplitKind.Equal, invalid, t.add)}</p>
        )}
      </aside>
    </div>
  );
}
