/**
 * Import from Money Manager: somebody's history from Realbyte's Money Manager
 * app, from its Excel export, into the private ledger.
 *
 * Four steps, all on the phone (no network, no AI): pick the .xlsx; see what is
 * in it (expenses, income, transfers left out, rows nobody could read, the date
 * range and totals); match each Money Manager category to one of ours, or leave
 * its entries out; import. Reading lives in `@waves/core`
 * (`parseMoneyManagerRows`); this screen only drives it.
 *
 * Every entry is one queued change, like one typed in by hand (ADR-005), and its
 * id comes from the file, so importing the same export again adds only what is
 * new. The ids this run created are kept on the phone so the import can be
 * undone as a whole.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Pressable, ScrollView, View } from 'react-native';

import {
  format,
  INCOME_SOURCES,
  incomeTags,
  MM_MAX_ROWS,
  mmCategoryGroups,
  mmRecords,
  money,
  MutationKind,
  parseMoneyManagerRows,
  personalScope,
  type CurrencyCode,
  type MmCategoryGroup,
  type MmCategoryTarget,
  type MmParse,
} from '@waves/core';
import {
  Button,
  Callout,
  directionalIcon,
  iconSize,
  ProgressBar,
  Row,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';

import { CategoryBadge, useLabelledCategoryCatalog } from '@/components/Category';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { SourceGlyph, useSourceLabel } from '@/components/IncomeSource';
import { PersonalGuard } from '@/components/PersonalGuard';
import {
  SwitcherBenefitsCard,
  SwitcherBonusGranted,
  SwitcherSummary,
  useSwitcherBonusRetry,
} from '@/components/personal/SwitcherBenefits';
import { PlainHeader, SectionHeader, StandardCard } from '@/components/standard';
import { useCategoryTags, useUpsertTag } from '@/data/hooks';
import { todayIso, usePersonalRecordIds } from '@/data/personal';
import { deviceCountry, fill, plural, useStrings } from '@/i18n';
import { useAuth, useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { formatDay } from '@/lib/dates/format';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import {
  isMmSpreadsheet,
  MM_MAX_FILE_BYTES,
  MmFileError,
  rowsFromWorkbook,
} from '@/lib/moneyManagerImport/file';
import {
  clearLastMmImport,
  loadLastMmImport,
  saveLastMmImport,
  type LastMmImport,
} from '@/lib/moneyManagerImport/lastImport';
import {
  initialTargets,
  mappingCounts,
  summarise,
  type MmChoice,
} from '@/lib/moneyManagerImport/mapping';
import { undoMmImport, writeMmRecords } from '@/lib/moneyManagerImport/run';
import { useSync } from '@/sync';

type Parsed = Extract<MmParse, { ok: true }>;

type Step =
  | { readonly name: 'pick' }
  | { readonly name: 'reading' }
  | { readonly name: 'preview' }
  | { readonly name: 'map' }
  | { readonly name: 'importing'; readonly done: number; readonly total: number }
  | {
      readonly name: 'done';
      readonly added: number;
      readonly already: number;
      readonly cancelled: boolean;
      readonly failed: boolean;
    }
  | { readonly name: 'undoing'; readonly done: number; readonly total: number };

/** Yield one frame, so a progress change paints before the thread is busy again. */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

const PICKER_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/octet-stream',
];

export default function MoneyManagerImportScreen() {
  return (
    <PersonalGuard>
      <MoneyManagerImportBody />
    </PersonalGuard>
  );
}

function MoneyManagerImportBody() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.personalTools.mmImport;
  const clearance = useBottomClearance() + theme.spacing.xl;
  const ownerId = useViewerId() ?? '';
  const { isGuest } = useAuth();
  // A bonus an earlier import left pending (offline, or still syncing): asked again quietly.
  const bonusFromRetry = useSwitcherBonusRetry(ownerId, isGuest);
  const currency = useDefaultCurrency();
  const { mutate, flush } = useSync();
  const { confirm } = useDialog();
  const knownIds = usePersonalRecordIds();
  const catalog = useLabelledCategoryCatalog();
  const tags = useCategoryTags().data;
  const sourceLabel = useSourceLabel();
  const upsertTag = useUpsertTag();

  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [targets, setTargets] = useState<Record<string, MmCategoryTarget>>({});
  const [editing, setEditing] = useState<MmCategoryGroup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastImport, setLastImport] = useState<LastMmImport | null>(null);
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const cancelled = useRef(false);

  useEffect(() => {
    let live = true;
    void loadLastMmImport(ownerId).then((last) => {
      if (live) setLastImport(last);
    });
    return () => {
      live = false;
    };
  }, [ownerId]);

  const choices = useMemo(
    () => ({
      expense: catalog.visible.map((entry): MmChoice => ({ id: entry.key, label: entry.label })),
      income: [
        ...INCOME_SOURCES.map((source): MmChoice => ({
          id: source.id,
          label: sourceLabel(source.id) ?? source.label,
        })),
        ...incomeTags(tags ?? [])
          .filter((entry) => !entry.hidden)
          .map((entry): MmChoice => ({ id: entry.key, label: entry.label })),
      ],
    }),
    [catalog.visible, tags, sourceLabel],
  );

  const groups = useMemo(() => (parsed ? mmCategoryGroups(parsed.rows) : []), [parsed]);
  const summary = useMemo(() => (parsed ? summarise(parsed.rows) : null), [parsed]);
  const counts = useMemo(() => mappingCounts(groups, targets), [groups, targets]);

  const fmt = useCallback(
    (amount: bigint, code: string): string =>
      format(money(amount, code as CurrencyCode), { locale, trimZeros: true }),
    [locale],
  );
  const totalsText = (totals: Readonly<Record<string, bigint>>): string =>
    Object.entries(totals)
      .map(([code, amount]) => fmt(amount, code))
      .join(' + ');

  const choose = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setNotice(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: PICKER_TYPES,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) return;
      if (!isMmSpreadsheet(asset.name, asset.mimeType)) {
        setError(s.errUnreadable);
        return;
      }
      if ((asset.size ?? 0) > MM_MAX_FILE_BYTES) {
        setError(s.errTooLarge);
        return;
      }
      setStep({ name: 'reading' });
      await nextFrame();
      const file = new FileSystem.File(asset.uri);
      const bytes = await file.bytes();
      try {
        if (file.exists) file.delete();
      } catch {
        // Best-effort cleanup; the bytes are already in memory.
      }
      const rows = await rowsFromWorkbook(bytes);
      await nextFrame();
      const result = parseMoneyManagerRows(rows, {
        fallbackCurrency: currency,
        idSeed: ownerId,
        country: deviceCountry(),
        today: todayIso(),
      });
      if (!result.ok) {
        setStep({ name: 'pick' });
        setError(
          result.reason === 'too_many_rows'
            ? fill(s.errTooManyRows, { max: MM_MAX_ROWS.toLocaleString(locale) })
            : result.reason === 'empty'
              ? s.errEmpty
              : s.errLayout,
        );
        return;
      }
      if (result.rows.length === 0) {
        setStep({ name: 'pick' });
        setError(s.errNothing);
        return;
      }
      setParsed(result);
      setTargets(initialTargets(mmCategoryGroups(result.rows), choices, deviceCountry()));
      setStep({ name: 'preview' });
    } catch (caught) {
      setStep({ name: 'pick' });
      if (caught instanceof MmFileError) {
        setError(
          caught.failure === 'too_large'
            ? s.errTooLarge
            : caught.failure === 'empty'
              ? s.errEmpty
              : caught.failure === 'too_many_rows'
                ? fill(s.errTooManyRows, { max: MM_MAX_ROWS.toLocaleString(locale) })
                : s.errUnreadable,
        );
      } else setError(friendlyError(caught, s.errUnreadable, 'mmImport.read'));
    } finally {
      busy.current = false;
    }
  };

  const runImport = async (): Promise<void> => {
    if (busy.current || !parsed || !ownerId) return;
    busy.current = true;
    cancelled.current = false;
    const scope = personalScope(ownerId);
    const { records } = mmRecords(parsed.rows, targets);
    // A snapshot: the import's own writes must not count as "already there".
    const existing = new Set(knownIds);
    const written: string[] = [];
    let outcome: Extract<Step, { name: 'done' }> = {
      name: 'done',
      added: 0,
      already: 0,
      cancelled: false,
      failed: false,
    };
    setStep({ name: 'importing', done: 0, total: records.length });
    await nextFrame();
    try {
      const result = await writeMmRecords(records, {
        existing,
        upsert: async (record) => {
          await mutate(MutationKind.PersonalUpsert, scope, {
            recordId: record.recordId,
            recordKind: 'txn',
            data: record.data,
          });
          written.push(record.recordId);
        },
        onProgress: (done, total) => setStep({ name: 'importing', done, total }),
        isCancelled: () => cancelled.current,
        yieldToUi: nextFrame,
      });
      outcome = {
        ...outcome,
        added: result.written.length,
        already: result.alreadyThere,
        cancelled: result.cancelled,
      };
    } catch {
      outcome = { ...outcome, added: written.length, failed: true };
    } finally {
      if (written.length > 0) {
        const last = { at: new Date().toISOString(), ids: written };
        await saveLastMmImport(ownerId, last).catch(() => {});
        setLastImport(last);
      }
      // Durable on disk already; this only asks the queue to leave sooner.
      void flush([scope]);
      busy.current = false;
      setStep(outcome);
    }
  };

  const undo = async (): Promise<void> => {
    if (busy.current || !lastImport || !ownerId) return;
    const ok = await confirm({
      title: s.undoTitle,
      body: plural(locale, lastImport.ids.length, s.undoBody),
      confirmLabel: s.undoConfirm,
      tone: 'danger',
    });
    if (!ok) return;
    busy.current = true;
    const scope = personalScope(ownerId);
    setStep({ name: 'undoing', done: 0, total: lastImport.ids.length });
    await nextFrame();
    try {
      const removed = await undoMmImport(lastImport.ids, {
        remove: async (recordId) => {
          await mutate(MutationKind.PersonalDelete, scope, { recordId });
        },
        onProgress: (done, total) => setStep({ name: 'undoing', done, total }),
        yieldToUi: nextFrame,
      });
      await clearLastMmImport(ownerId).catch(() => {});
      setLastImport(null);
      setNotice(plural(locale, removed, s.undone));
      void flush([scope]);
    } catch (caught) {
      setError(friendlyError(caught, s.failed, 'mmImport.undo'));
    } finally {
      busy.current = false;
      setParsed(null);
      setStep({ name: 'pick' });
    }
  };

  const createCategory = async (group: MmCategoryGroup): Promise<void> => {
    if (creating) return;
    setCreating(true);
    try {
      const id = await upsertTag.mutateAsync({ label: group.name });
      setTargets((current) => ({ ...current, [group.key]: { kind: 'category', id } }));
      setEditing(null);
    } catch (caught) {
      setError(friendlyError(caught, s.failed, 'mmImport.newCategory'));
    } finally {
      setCreating(false);
    }
  };

  const labelFor = (group: MmCategoryGroup): string => {
    const target = targets[group.key];
    if (!target || target.kind === 'skip') return s.skip;
    const list = choices[group.kind];
    return list.find((choice) => choice.id === target.id)?.label ?? target.id;
  };

  const headerTitle =
    step.name === 'map' ? s.mapTitle : step.name === 'done' ? s.doneTitle : s.title;
  const onBack =
    step.name === 'map'
      ? () => setStep({ name: 'preview' })
      : step.name === 'importing' || step.name === 'undoing'
        ? () => {}
        : () => router.back();

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={headerTitle}
        onBack={onBack}
        hideBack={step.name === 'importing' || step.name === 'undoing'}
      />
      {step.name === 'map' && parsed ? (
        <MappingList
          groups={groups}
          labelFor={labelFor}
          isSkipped={(group) => targets[group.key]?.kind !== 'category'}
          totalsText={totalsText}
          onEdit={setEditing}
          footer={
            <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.lg }}>
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {[
                  plural(locale, counts.importing, s.importing),
                  counts.skipping > 0 ? plural(locale, counts.skipping, s.skipping) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Button
                label={s.importButton}
                fullWidth
                disabled={counts.importing === 0}
                onPress={() => void runImport()}
              />
            </View>
          }
          clearance={clearance}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
        >
          {error ? (
            <Callout tone="negative" onDismiss={() => setError(null)} dismissLabel={t.common.close}>
              {error}
            </Callout>
          ) : null}
          {notice ? (
            <Callout
              tone="positive"
              onDismiss={() => setNotice(null)}
              dismissLabel={t.common.close}
            >
              {notice}
            </Callout>
          ) : null}

          {step.name === 'pick' || step.name === 'reading' ? (
            <>
              <Text variant="body" style={{ color: theme.color.text }}>
                {s.intro}
              </Text>
              {bonusFromRetry ? <SwitcherBonusGranted questions={bonusFromRetry} /> : null}
              <SwitcherBenefitsCard ownerId={ownerId} isGuest={isGuest} />
              <StandardCard style={{ gap: theme.spacing.sm }}>
                <Text variant="subheading">{s.howTitle}</Text>
                <Text variant="body" style={{ color: theme.color.textMuted }}>
                  {s.howSteps}
                </Text>
              </StandardCard>
              <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
                <Ionicons
                  name="lock-closed-outline"
                  size={iconSize.sm}
                  color={theme.color.textMuted}
                  style={{ marginTop: 2 }}
                />
                <Text variant="caption" style={{ flex: 1, color: theme.color.textMuted }}>
                  {s.privacy}
                </Text>
              </Row>
              {step.name === 'reading' ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Text variant="body">{s.reading}</Text>
                  <ProgressBar progress={null} />
                </View>
              ) : (
                <Button label={s.pick} fullWidth onPress={() => void choose()} />
              )}
              {lastImport && step.name === 'pick' ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Text variant="caption" style={{ color: theme.color.textMuted }}>
                    {fill(s.lastImport, { date: formatDay(lastImport.at, locale) })}
                  </Text>
                  <Button
                    label={s.undo}
                    variant="ghostDanger"
                    fullWidth
                    onPress={() => void undo()}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {step.name === 'preview' && parsed && summary ? (
            <>
              <SectionHeader title={s.previewTitle} />
              <StandardCard style={{ gap: theme.spacing.md }}>
                {parsed.dateRange ? (
                  <Text variant="subheading">
                    {fill(s.dateRange, {
                      from: formatDay(parsed.dateRange.from, locale),
                      to: formatDay(parsed.dateRange.to, locale),
                    })}
                  </Text>
                ) : null}
                <PreviewLine
                  icon="arrow-up-outline"
                  label={plural(locale, summary.expenses, s.expenses)}
                  value={summary.expenses > 0 ? `${s.spent} ${totalsText(summary.spent)}` : null}
                />
                <PreviewLine
                  icon="arrow-down-outline"
                  label={plural(locale, summary.incomes, s.incomes)}
                  value={summary.incomes > 0 ? `${s.earned} ${totalsText(summary.earned)}` : null}
                />
                {parsed.transfers > 0 ? (
                  <PreviewLine
                    icon="swap-horizontal-outline"
                    label={plural(locale, parsed.transfers, s.transfers)}
                    value={s.transfersNote}
                    muted
                  />
                ) : null}
                {parsed.unrecognised > 0 ? (
                  <PreviewLine
                    icon="help-circle-outline"
                    label={plural(locale, parsed.unrecognised, s.unrecognised)}
                    value={s.unrecognisedNote}
                    muted
                  />
                ) : null}
              </StandardCard>
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {fill(s.currencyNote, { code: parsed.currency })}
              </Text>
              {parsed.dateOrderGuessed ? (
                <Text variant="caption" style={{ color: theme.color.textMuted }}>
                  {s.dateOrderNote}
                </Text>
              ) : null}
              <Button label={s.next} fullWidth onPress={() => setStep({ name: 'map' })} />
              <Button
                label={s.pickAnother}
                variant="ghost"
                fullWidth
                onPress={() => {
                  setParsed(null);
                  setStep({ name: 'pick' });
                }}
              />
            </>
          ) : null}

          {step.name === 'importing' || step.name === 'undoing' ? (
            <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.xl }}>
              <Text variant="subheading">
                {step.name === 'importing' ? s.importingTitle : s.undoing}
              </Text>
              <ProgressBar progress={step.total > 0 ? step.done / step.total : null} />
              <Text
                variant="caption"
                style={{ color: theme.color.textMuted }}
                accessibilityLiveRegion="polite"
              >
                {fill(s.progress, {
                  done: step.done.toLocaleString(locale),
                  total: step.total.toLocaleString(locale),
                })}
              </Text>
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {s.keepOpen}
              </Text>
              {step.name === 'importing' ? (
                <Button
                  label={s.cancel}
                  variant="secondary"
                  fullWidth
                  onPress={() => {
                    cancelled.current = true;
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {step.name === 'done' ? (
            <>
              <StandardCard style={{ gap: theme.spacing.sm }}>
                <Text variant="subheading">{plural(locale, step.added, s.doneAdded)}</Text>
                {step.already > 0 ? (
                  <Text variant="body" style={{ color: theme.color.textMuted }}>
                    {plural(locale, step.already, s.doneAlready)}
                  </Text>
                ) : null}
                {step.cancelled ? (
                  <Text variant="body" style={{ color: theme.color.textMuted }}>
                    {s.doneCancelled}
                  </Text>
                ) : null}
                {step.failed ? (
                  <Text variant="body" style={{ color: theme.color.negative }}>
                    {s.failed}
                  </Text>
                ) : null}
                {step.added > 0 ? (
                  <Text variant="caption" style={{ color: theme.color.textMuted }}>
                    {s.doneSyncNote}
                  </Text>
                ) : null}
              </StandardCard>
              {!step.failed ? (
                <SwitcherSummary
                  ownerId={ownerId}
                  isGuest={isGuest}
                  imported={step.added + step.already}
                  flush={() => flush([personalScope(ownerId)])}
                />
              ) : null}
              <Button
                label={s.openLedger}
                fullWidth
                onPress={() => router.navigate('/(tabs)/me')}
              />
              {lastImport && step.added > 0 ? (
                <Button
                  label={s.undo}
                  variant="ghostDanger"
                  fullWidth
                  onPress={() => void undo()}
                />
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}

      {editing ? (
        <SheetOverlay title={editing.name || s.noCategory} onClose={() => setEditing(null)}>
          <View style={{ gap: theme.spacing.xs }}>
            <ChoiceRow
              label={s.skipRows}
              selected={targets[editing.key]?.kind === 'skip'}
              leading={
                <View style={{ width: 32, alignItems: 'center' }}>
                  <Ionicons
                    name="remove-circle-outline"
                    size={iconSize.md}
                    color={theme.color.textMuted}
                  />
                </View>
              }
              onPress={() => {
                setTargets((current) => ({ ...current, [editing.key]: { kind: 'skip' } }));
                setEditing(null);
              }}
            />
            {choices[editing.kind].map((choice) => {
              const target = targets[editing.key];
              return (
                <ChoiceRow
                  key={choice.id}
                  label={choice.label}
                  selected={target?.kind === 'category' && target.id === choice.id}
                  leading={
                    editing.kind === 'income' ? (
                      <SourceGlyph id={choice.id} size={32} />
                    ) : (
                      <CategoryBadge category={choice.id} meta={null} size={32} />
                    )
                  }
                  onPress={() => {
                    setTargets((current) => ({
                      ...current,
                      [editing.key]: { kind: 'category', id: choice.id },
                    }));
                    setEditing(null);
                  }}
                />
              );
            })}
            {editing.kind === 'expense' &&
            editing.name.trim() !== '' &&
            !choices.expense.some(
              (choice) => choice.label.trim().toLowerCase() === editing.name.trim().toLowerCase(),
            ) ? (
              <ChoiceRow
                label={fill(s.newCategoryHint, { name: editing.name.trim() })}
                leading={
                  <View style={{ width: 32, alignItems: 'center' }}>
                    <Ionicons name="add" size={iconSize.md} color={theme.color.brand} />
                  </View>
                }
                onPress={() => void createCategory(editing)}
              />
            ) : null}
          </View>
        </SheetOverlay>
      ) : null}
    </Screen>
  );
}

function PreviewLine({
  icon,
  label,
  value,
  muted = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | null;
  muted?: boolean;
}) {
  const theme = useTheme();
  return (
    <Row style={{ gap: theme.spacing.md, alignItems: 'flex-start' }}>
      <Ionicons
        name={icon}
        size={iconSize.md}
        color={muted ? theme.color.textMuted : theme.color.text}
        style={{ marginTop: 2 }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" style={{ color: muted ? theme.color.textMuted : theme.color.text }}>
          {label}
        </Text>
        {value ? (
          <Text variant="caption" style={{ color: theme.color.textMuted }}>
            {value}
          </Text>
        ) : null}
      </View>
    </Row>
  );
}

type MapItem =
  | { readonly kind: 'intro'; readonly key: string }
  | { readonly kind: 'header'; readonly key: string; readonly title: string }
  | { readonly kind: 'row'; readonly key: string; readonly group: MmCategoryGroup };

function MappingList({
  groups,
  labelFor,
  isSkipped,
  totalsText,
  onEdit,
  footer,
  clearance,
}: {
  groups: readonly MmCategoryGroup[];
  labelFor: (group: MmCategoryGroup) => string;
  isSkipped: (group: MmCategoryGroup) => boolean;
  totalsText: (totals: Readonly<Record<string, bigint>>) => string;
  onEdit: (group: MmCategoryGroup) => void;
  footer: React.ReactElement;
  clearance: number;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.personalTools.mmImport;
  const items = useMemo((): MapItem[] => {
    const out: MapItem[] = [{ kind: 'intro', key: 'intro' }];
    const spending = groups.filter((group) => group.kind === 'expense');
    const income = groups.filter((group) => group.kind === 'income');
    if (spending.length > 0) {
      out.push({ kind: 'header', key: 'h:expense', title: s.spendingSection });
      for (const group of spending) out.push({ kind: 'row', key: group.key, group });
    }
    if (income.length > 0) {
      out.push({ kind: 'header', key: 'h:income', title: s.incomeSection });
      for (const group of income) out.push({ kind: 'row', key: group.key, group });
    }
    return out;
  }, [groups, s.spendingSection, s.incomeSection]);

  const renderItem = ({ item }: ListRenderItemInfo<MapItem>) => {
    if (item.kind === 'intro') {
      return (
        <Text
          variant="body"
          style={{ color: theme.color.textMuted, paddingBottom: theme.spacing.md }}
        >
          {s.mapIntro}
        </Text>
      );
    }
    if (item.kind === 'header') {
      return (
        <View style={{ paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xs }}>
          <SectionHeader title={item.title} />
        </View>
      );
    }
    const { group } = item;
    const name = group.name || s.noCategory;
    const skipped = isSkipped(group);
    const target = labelFor(group);
    const detail = `${plural(locale, group.count, s.entries)} · ${totalsText(group.totals)}`;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${detail}, ${target}`}
        onPress={() => onEdit(group)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          minHeight: 56,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="caption" numberOfLines={1} style={{ color: theme.color.textMuted }}>
            {detail}
          </Text>
        </View>
        <Text
          variant="caption"
          numberOfLines={1}
          style={{
            maxWidth: '45%',
            color: skipped ? theme.color.textMuted : theme.color.brand,
            textDecorationLine: skipped ? 'line-through' : 'none',
          }}
        >
          {target}
        </Text>
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.sm}
          color={theme.color.textMuted}
        />
      </Pressable>
    );
  };

  return (
    <FlashList
      data={items}
      extraData={`${locale}|${theme.scheme}|${groups.map(labelFor).join('|')}`}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.kind}
      drawDistance={1500}
      renderItem={renderItem}
      ListFooterComponent={footer}
      contentContainerStyle={{
        paddingHorizontal: theme.spacing.lg,
        paddingBottom: clearance,
      }}
    />
  );
}
