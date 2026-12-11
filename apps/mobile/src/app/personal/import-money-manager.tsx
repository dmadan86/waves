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
 *
 * The same screen, with `mode="any"` (route /personal/import-spreadsheet), takes
 * any app's CSV or Excel export or a sheet somebody kept: it picks a sheet when
 * a workbook has several, works out the columns (`detectLedgerMapping`: Money
 * Manager, the presets, header words, then the cells), and shows the column step
 * unless a preset or the person's last choice for this header row already
 * settles it. After that the flow is the one above, through the same engine.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Pressable, ScrollView, View } from 'react-native';

import {
  detectLedgerMapping,
  format,
  INCOME_SOURCES,
  incomeTags,
  LEDGER_PRESET_NAMES,
  ledgerCellText,
  ledgerMappingGaps,
  MM_MAX_ROWS,
  mmCategoryGroups,
  importSourceFor,
  mmRecords,
  money,
  MutationKind,
  parseMoneyManagerRows,
  personalScope,
  type CurrencyCode,
  type ImportReportSource,
  type LedgerDetection,
  type LedgerMapping,
  type MmCategoryGroup,
  type MmCategoryTarget,
  type MmCell,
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
import { LedgerColumnsStep } from '@/components/import/LedgerColumnsStep';
import { ImportReportButton } from '@/components/ImportReportButton';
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
import { deviceCountry, fill, plural, STRINGS_BY_LANGUAGE, useStrings } from '@/i18n';
import { useAuth, useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { formatDay } from '@/lib/dates/format';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import type { HeldFile } from '@/lib/importReport/prepare';
import { loadSavedColumns, parseInSlices, saveColumns } from '@/lib/moneyManagerImport/columns';
import {
  isCsvFile,
  isMmSpreadsheet,
  MM_MAX_FILE_BYTES,
  MmFileError,
  rowsFromWorkbook,
  sheetsFromFile,
  type ImportSheet,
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

/** `mm`: Money Manager's export only. `any`: any app's CSV or Excel export, or a sheet. */
export type ImportMode = 'mm' | 'any';

type Step =
  | { readonly name: 'pick' }
  | { readonly name: 'reading' }
  | { readonly name: 'sheet' }
  | { readonly name: 'columns' }
  | { readonly name: 'parsing'; readonly done: number; readonly total: number }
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

/** Any spreadsheet: Excel, and the text types pickers give a CSV. */
const ANY_PICKER_TYPES = [
  ...PICKER_TYPES,
  'text/csv',
  'text/comma-separated-values',
  'text/tab-separated-values',
  'text/plain',
  'application/csv',
];

/** A sheet as text, for a failure report (a workbook travels as its cells). */
const textCells = (rows: readonly (readonly MmCell[])[]): string[][] =>
  rows.map((row) => row.map((cell) => ledgerCellText(cell)));

/** Why reading failed, for the opt-in report: the string key of the message shown. */
type ReadFailure =
  'errUnreadable' | 'errTooLarge' | 'errEmpty' | 'errTooManyRows' | 'errLayout' | 'errNothing';

export default function MoneyManagerImportScreen() {
  return (
    <PersonalGuard>
      <MoneyManagerImportBody />
    </PersonalGuard>
  );
}

export function MoneyManagerImportBody({ mode = 'mm' }: { mode?: ImportMode }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = useMemo(
    () =>
      mode === 'any'
        ? { ...t.personalTools.mmImport, ...t.ledgerImport.any }
        : t.personalTools.mmImport,
    [mode, t],
  );
  const l = t.ledgerImport;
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
  // The spreadsheet path: the file's sheets, the one chosen, and its columns.
  const [sheets, setSheets] = useState<readonly ImportSheet[]>([]);
  const [sheetRows, setSheetRows] = useState<readonly (readonly MmCell[])[]>([]);
  const [detection, setDetection] = useState<LedgerDetection | null>(null);
  const [mapping, setMapping] = useState<LedgerMapping | null>(null);
  const [columnsNotice, setColumnsNotice] = useState<string | null>(null);
  // The picked file, kept in memory until the next pick so a read failure can be
  // sent if (and only if) the person taps the button under the error.
  const heldFile = useRef<HeldFile | null>(null);
  // The failure shown, with the file as it was then, for the report button.
  const [failure, setFailure] = useState<{ key: ReadFailure; file: HeldFile | null } | null>(null);
  const busy = useRef(false);
  const cancelled = useRef(false);
  const reportSource: ImportReportSource = mode === 'any' ? 'spreadsheet' : 'money_manager';

  /** Show a reading failure, and offer the report when the file can be sent. */
  const fail = (key: ReadFailure, values?: Record<string, string>): void => {
    setStep({ name: 'pick' });
    setError(values ? fill(s[key], values) : s[key]);
    setFailure({ key, file: heldFile.current });
  };

  /** The failure in English, for the admin who reads the report. */
  const englishFailure = (key: ReadFailure): string => {
    const en = STRINGS_BY_LANGUAGE.en;
    return mode === 'any' && (key === 'errUnreadable' || key === 'errLayout')
      ? en.ledgerImport.any[key]
      : en.personalTools.mmImport[key];
  };

  /** Why rows were left out, by reason, and the first of their row numbers. */
  const unreadableDetail = (result: Parsed): string => {
    const parts = [
      result.skipped.date > 0 ? plural(locale, result.skipped.date, l.summary.badDate) : null,
      result.skipped.amount > 0 ? plural(locale, result.skipped.amount, l.summary.badAmount) : null,
      result.skipped.type > 0 ? plural(locale, result.skipped.type, l.summary.badType) : null,
      result.skipped.zero > 0 ? plural(locale, result.skipped.zero, l.summary.zero) : null,
    ].filter((part): part is string => part !== null);
    const lines =
      result.unreadableLines.length > 0
        ? fill(l.summary.rows, {
            lines: result.unreadableLines
              .slice(0, 8)
              .map((line) => line.toLocaleString(locale))
              .join(', '),
          })
        : '';
    return [parts.join(' · '), lines].filter(Boolean).join('\n');
  };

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

  const parseOptions = () => ({
    fallbackCurrency: currency,
    idSeed: ownerId,
    country: deviceCountry(),
    today: todayIso(),
  });

  /** A parse that read nothing usable becomes a message; one that did, the preview. */
  const showParsed = (result: MmParse): void => {
    if (!result.ok) {
      if (result.reason === 'too_many_rows') {
        fail('errTooManyRows', { max: MM_MAX_ROWS.toLocaleString(locale) });
      } else fail(result.reason === 'empty' ? 'errEmpty' : 'errLayout');
      return;
    }
    if (result.rows.length === 0) {
      fail('errNothing');
      return;
    }
    setParsed(result);
    setTargets(initialTargets(mmCategoryGroups(result.rows), choices, deviceCountry()));
    setStep({ name: 'preview' });
  };

  /** Read the chosen sheet in full with these columns, a slice at a time. */
  const readColumns = async (
    rows: readonly (readonly MmCell[])[],
    found: LedgerDetection,
    columns: LedgerMapping,
  ): Promise<void> => {
    setStep({ name: 'parsing', done: 0, total: rows.length });
    await nextFrame();
    const result = await parseInSlices(rows, columns, parseOptions(), {
      yieldToUi: nextFrame,
      onProgress: (done, total) => setStep({ name: 'parsing', done, total }),
    });
    // Remember what worked for this header row, so the same app's next export is one tap.
    if (result.ok && result.rows.length > 0 && !found.preset) {
      await saveColumns(found, columns).catch(() => {});
    }
    showParsed(result);
  };

  /** One sheet of the file: its columns worked out, then the column step or straight on. */
  const openSheet = async (sheet: ImportSheet): Promise<void> => {
    const found = detectLedgerMapping(sheet.rows);
    const saved = found.preset ? null : await loadSavedColumns(found);
    const columns = saved ?? found.mapping;
    setSheetRows(sheet.rows);
    setDetection(found);
    setMapping(columns);
    setColumnsNotice(
      saved
        ? l.columns.remembered
        : found.preset
          ? fill(l.columns.preset, { app: LEDGER_PRESET_NAMES[found.preset] })
          : null,
    );
    const settled =
      (saved !== null || found.preset !== null) && ledgerMappingGaps(columns).length === 0;
    if (settled) await readColumns(sheet.rows, found, columns);
    else setStep({ name: 'columns' });
  };

  const choose = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setNotice(null);
    setFailure(null);
    heldFile.current = null;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: mode === 'any' ? ANY_PICKER_TYPES : PICKER_TYPES,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) return;
      const csv = mode === 'any' && isCsvFile(asset.name, asset.mimeType);
      if (!csv && !isMmSpreadsheet(asset.name, asset.mimeType)) {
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
      if (csv) heldFile.current = { name: asset.name, kind: 'csv', bytes };

      if (mode === 'mm') {
        const rows = await rowsFromWorkbook(bytes);
        heldFile.current = { name: asset.name, kind: 'xlsx', cells: textCells(rows) };
        await nextFrame();
        showParsed(parseMoneyManagerRows(rows, parseOptions()));
        return;
      }

      const found = await sheetsFromFile(bytes, asset.name, asset.mimeType);
      if (!csv) {
        heldFile.current = { name: asset.name, kind: 'xlsx', cells: textCells(found[0]!.rows) };
      }
      await nextFrame();
      setSheets(found);
      if (found.length > 1) setStep({ name: 'sheet' });
      else await openSheet(found[0]!);
    } catch (caught) {
      if (caught instanceof MmFileError) {
        if (caught.failure === 'too_many_rows') {
          fail('errTooManyRows', { max: MM_MAX_ROWS.toLocaleString(locale) });
        } else {
          fail(
            caught.failure === 'too_large'
              ? 'errTooLarge'
              : caught.failure === 'empty'
                ? 'errEmpty'
                : 'errUnreadable',
          );
        }
      } else {
        setStep({ name: 'pick' });
        setError(friendlyError(caught, s.errUnreadable, 'mmImport.read'));
      }
    } finally {
      busy.current = false;
    }
  };

  const pickSheet = async (sheet: ImportSheet): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (heldFile.current?.kind === 'xlsx') {
        heldFile.current = { ...heldFile.current, cells: textCells(sheet.rows) };
      }
      await openSheet(sheet);
    } finally {
      busy.current = false;
    }
  };

  const confirmColumns = async (): Promise<void> => {
    if (busy.current || !detection || !mapping) return;
    busy.current = true;
    try {
      await readColumns(sheetRows, detection, mapping);
    } finally {
      busy.current = false;
    }
  };

  const runImport = async (): Promise<void> => {
    if (busy.current || !parsed || !ownerId) return;
    busy.current = true;
    cancelled.current = false;
    const scope = personalScope(ownerId);
    const { records } = mmRecords(
      parsed.rows,
      targets,
      importSourceFor(mode, detection?.preset ?? null),
    );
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
    step.name === 'map'
      ? s.mapTitle
      : step.name === 'done'
        ? s.doneTitle
        : step.name === 'columns'
          ? l.columns.title
          : step.name === 'sheet'
            ? l.columns.sheetTitle
            : s.title;
  const locked = step.name === 'importing' || step.name === 'undoing' || step.name === 'parsing';
  const onBack =
    step.name === 'map'
      ? () => setStep({ name: 'preview' })
      : step.name === 'columns' || step.name === 'sheet'
        ? () => setStep({ name: 'pick' })
        : locked
          ? () => {}
          : () => router.back();

  return (
    <Screen edges={[]}>
      <PlainHeader title={headerTitle} onBack={onBack} hideBack={locked} />
      {step.name === 'columns' && detection && mapping ? (
        <LedgerColumnsStep
          rows={sheetRows}
          headers={detection.headers}
          mapping={mapping}
          onChange={setMapping}
          onContinue={() => void confirmColumns()}
          notice={columnsNotice}
          fallbackCurrency={currency}
          idSeed={ownerId}
          country={deviceCountry()}
          today={todayIso()}
          clearance={clearance}
        />
      ) : step.name === 'map' && parsed ? (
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
          {error && failure && step.name === 'pick' ? (
            <ImportReportButton
              source={reportSource}
              file={failure.file}
              errorStage="read"
              errorCode={failure.key}
              errorMessage={englishFailure(failure.key)}
            />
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
              <SwitcherBenefitsCard
                ownerId={ownerId}
                isGuest={isGuest}
                granted={bonusFromRetry !== null}
              />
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

          {step.name === 'sheet' ? (
            <View style={{ gap: theme.spacing.sm }}>
              <Text variant="body" style={{ color: theme.color.textMuted }}>
                {l.columns.sheetIntro}
              </Text>
              {sheets.map((sheet, index) => (
                <ChoiceRow
                  key={`${index}:${sheet.name}`}
                  label={`${sheet.name || fill(l.columns.column, { n: index + 1 })} · ${plural(locale, sheet.rows.length, l.columns.sheetRows)}`}
                  leading={
                    <View style={{ width: 32, alignItems: 'center' }}>
                      <Ionicons name="grid-outline" size={iconSize.md} color={theme.color.brand} />
                    </View>
                  }
                  onPress={() => void pickSheet(sheet)}
                />
              ))}
            </View>
          ) : null}

          {step.name === 'parsing' ? (
            <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.xl }}>
              <Text variant="subheading">{s.reading}</Text>
              <ProgressBar progress={step.total > 0 ? step.done / step.total : null} />
              <Text
                variant="caption"
                style={{ color: theme.color.textMuted }}
                accessibilityLiveRegion="polite"
              >
                {fill(l.columns.reading, {
                  done: step.done.toLocaleString(locale),
                  total: step.total.toLocaleString(locale),
                })}
              </Text>
            </View>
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
                {parsed.skipped.balance > 0 ? (
                  <PreviewLine
                    icon="calculator-outline"
                    label={plural(locale, parsed.skipped.balance, l.summary.balances)}
                    value={l.summary.balancesNote}
                    muted
                  />
                ) : null}
                {parsed.unrecognised > 0 ? (
                  <PreviewLine
                    icon="help-circle-outline"
                    label={plural(locale, parsed.unrecognised, s.unrecognised)}
                    value={[s.unrecognisedNote, unreadableDetail(parsed)]
                      .filter(Boolean)
                      .join('\n')}
                    muted
                  />
                ) : null}
              </StandardCard>
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {mode === 'any' && parsed.currency !== currency
                  ? fill(l.summary.foreignCurrency, { code: parsed.currency, home: currency })
                  : fill(s.currencyNote, { code: parsed.currency })}
              </Text>
              {parsed.dateOrderGuessed ? (
                <Text variant="caption" style={{ color: theme.color.textMuted }}>
                  {s.dateOrderNote}
                </Text>
              ) : null}
              <Button label={s.next} fullWidth onPress={() => setStep({ name: 'map' })} />
              {mode === 'any' && detection && mapping ? (
                <Button
                  label={l.columns.change}
                  variant="secondary"
                  fullWidth
                  onPress={() => {
                    setParsed(null);
                    setStep({ name: 'columns' });
                  }}
                />
              ) : null}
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
