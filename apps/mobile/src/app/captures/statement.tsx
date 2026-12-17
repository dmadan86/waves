/**
 * Import a bank statement.
 *
 * Pick a file (or a screenshot of a page), see what it holds, tick what to add,
 * and the ticked rows land in Review as drafts on this phone. Nothing is posted
 * here: Review's own confirm flow is the only way a row becomes an expense.
 *
 *   Pro   a spreadsheet of one of the five big banks, or a PDF with a text
 *         layer, is read on the phone; anything else (a screenshot, a scanned
 *         PDF, a layout we do not know) is read by AI after account numbers are
 *         hidden. Nothing is kept.
 *   Free  a spreadsheet is read on the phone and previewed: how many
 *         transactions, how much spent, the first three rows. Then the paywall.
 *
 * The password of a protected PDF is typed and used on this phone only, inside
 * the PDF reader (`lib/statementImport/pdfReader.ts`); it is never sent, stored
 * or logged, and is cleared from the field as soon as it has been used.
 */

import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { ActivityIndicator, Platform, Pressable, TextInput, View } from 'react-native';

import {
  buildStatementDigest,
  categoriseMerchant,
  decodeBytes,
  format,
  looksLikeOfx,
  money,
  parseOfx,
  parseStatementText,
  parseStatementTable,
  planStatementImport,
  previewStatement,
  redactStatementText,
  STATEMENT_MAX_FILE_BYTES,
  STATEMENT_MAX_PAGES,
  type ExistingExpense,
  type ImportDateOrder,
  type TableRead,
  type StatementItem,
  type StatementPlan,
  type StatementRow,
  fallbackCurrency,
} from '@waves/core';
import { AiConsentSheet } from '@/components/AiConsentSheet';
import { trackFeature } from '@/lib/events';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { Button, Callout, Card, iconSize, MoneyText, Row, Screen, Text, useTheme } from '@waves/ui';

import { SignInWall } from '@/components/SignInWall';
import { useHouseholdLedger } from '@/data/householdLedger';
import { usePersonalLedger } from '@/data/personal';
import { ImportReportButton } from '@/components/ImportReportButton';
import { fill, STRINGS_BY_LANGUAGE, useStrings, type UiStrings } from '@/i18n';
import type { HeldFile } from '@/lib/importReport/prepare';
import { base64ToBytes } from '@/lib/voiceStreamPure';
import { todayIso } from '@/lib/expenseForm';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { tableFromBytes, GroupImportFileError } from '@/lib/groupImport/file';
import { ensureAiConsent } from '@/lib/aiConsent';
import { offerAttachment } from '@/lib/ask/attachmentHandoff';
import { pickReceiptImage } from '@/lib/image';
import { router } from '@/lib/navigation';
import { smsCaptureId } from '@/lib/smsCaptureId';
import { smsDrafts } from '@/lib/smsDraftStore';
import { dedupeKeyOf } from '@/lib/smsLocalDrafts';
import { useEntitlement } from '@/lib/useEntitlement';
import { callParseStatement, lastParseFailure } from '@/lib/statementImport/client';
import {
  classifyStatementError,
  fileExtension,
  safeErrorSummary,
  sizeBucket,
  statementErrorText,
  type StatementStage,
} from '@/lib/statementImport/failure';
import { reportScrubbed } from '@/lib/observability';
import { importMode, pickerNote } from '@/lib/statementImport/freeFirst';
import { useFreeFirst } from '@/lib/statementImport/useFreeFirst';
import { applyStatementPlan, draftDescription } from '@/lib/statementImport/drafts';
import { looksLikePdf, statementFileKind } from '@/lib/statementImport/fileKind';
import { PDF_READING_AVAILABLE, type PdfReadResult } from '@/lib/statementImport/pdfReader';
import { usePdfReader, type PdfReader } from '@/lib/statementImport/usePdfReader';
import { statementPreviewsLeft, spendStatementPreview } from '@/lib/statementImport/previews';
import {
  readStatementPages,
  type ReadFailure,
  type StatementPageInput,
} from '@/lib/statementImport/run';
import { usePreventCapture } from '@/lib/secretScreen';
import { otherOrder, statementRegion } from '@/lib/statementImport/region';
import { tableToPages } from '@/lib/statementImport/tablePages';

type Stage =
  | { name: 'pick' }
  | { name: 'working'; label: string }
  | {
      name: 'preview';
      count: number;
      spent: bigint;
      first: StatementRow[];
      left: number;
      currency: string;
    }
  | { name: 'password'; wrong: boolean }
  | { name: 'review' }
  | { name: 'saving' }
  | {
      name: 'done';
      added: number;
      enriched: number;
      skipped: number;
    };

/** What the phone could read itself, whatever the file was. */
type LocalRead = {
  rows: StatementRow[];
  currency: string;
  ambiguous: boolean;
  order: ImportDateOrder;
  table: TableRead | null;
};

/**
 * The reading failures a sent file could help fix. Not the ones about plans,
 * quotas, speed or size: those are not the reader's fault.
 */
const REPORTABLE = [
  'errUnknown',
  'errNothingFound',
  'errUnreadable',
  'errGeneric',
  'errPdfNotPdf',
  'errEmpty',
  'errDense',
  'errRefused',
  'errExpired',
] as const;

type ReportStage = 'file' | 'parse' | 'pdf' | 'reader' | 'save' | StatementStage;

/** The failed file and where it failed, snapshotted when the error is set. */
type Report = { file: HeldFile; stage: ReportStage; code: (typeof REPORTABLE)[number] };

function randomId(): string {
  const bytes = new Uint8Array(12);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function failureText(reason: ReadFailure, s: UiStrings['statementImport'], limit = 30): string {
  switch (reason) {
    case 'quota':
      return fill(s.errQuota, { limit });
    case 'unavailable':
      return s.errUnavailable;
    case 'rate':
      return s.errRate;
    case 'dense':
      return s.errDense;
    case 'refused':
      return s.errRefused;
    case 'expired':
      return s.errExpired;
    default:
      return s.errGeneric;
  }
}

export default function StatementImportScreen(): React.JSX.Element {
  const { isGuest } = useAuth();
  if (isGuest) return <SignInWall area="personal" />;
  return <StatementImport />;
}

/** The reader's hidden WebView sits beside the screen, so it survives every stage change. */
function StatementImport(): React.JSX.Element {
  const pdf = usePdfReader();
  return (
    <>
      <StatementImportBody pdf={pdf} />
      {pdf.element}
    </>
  );
}

function StatementImportBody({ pdf }: { pdf: PdfReader }): React.JSX.Element {
  usePreventCapture('statement-import');
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.statementImport;
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const { isPaid: paidPlan } = useEntitlement();
  // The server owns "has this account had its free one": asked on opening, never remembered here.
  const [freeFirst, setFreeFirst] = useFreeFirst(paidPlan);
  const [usedFreeFirst, setUsedFreeFirst] = useState(false);
  const mode = importMode(paidPlan, freeFirst);
  // Pro, or Free with the free one still to spend: the whole statement, every draft.
  const isPaid = mode !== 'teaser';
  const note = pickerNote(mode, s.freeFirst, s.freeNote);
  const { profile } = useAuth();
  const region = useMemo(() => statementRegion(profile?.country_code), [profile?.country_code]);
  // Opened from a household (`?space=`): the same flow, duplicates checked against, and drafts
  // filed to, that group.
  // `for=ask`: opened from the Ask chat's attach button. The rows read go back to the
  // chat as a digest (nothing is planned or saved as drafts), and on Free nothing the
  // phone cannot read itself is sent to the reader.
  const { space, for: openedFor } = useLocalSearchParams<{ space?: string; for?: string }>();
  const forAsk = openedFor === 'ask';
  const fileName = useRef('');
  // The chat's AI consent, asked before a statement goes to the server reader for the chat.
  const [consentOpen, setConsentOpen] = useState(false);
  const consentAnswer = useRef<((yes: boolean) => void) | null>(null);
  const askConsent = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        consentAnswer.current = resolve;
        setConsentOpen(true);
      }),
    [],
  );
  const answerConsent = (yes: boolean): void => {
    setConsentOpen(false);
    consentAnswer.current?.(yes);
    consentAnswer.current = null;
  };
  const personal = usePersonalLedger();
  const shared = useHouseholdLedger(space);
  const ledger = space ? shared : personal;
  const clearance = useBottomClearance(theme.spacing.xl);

  const [stage, setStageRaw] = useState<Stage>({ name: 'pick' });
  const [error, setErrorRaw] = useState<string | null>(null);
  // Set when the person cancels the reading: late results from the abandoned read are dropped.
  const cancelled = useRef(false);
  const setStage = useCallback((next: Stage) => {
    if (!cancelled.current) setStageRaw(next);
  }, []);
  // The picked file, kept in memory until the next pick so a failure can be
  // sent if (and only if) the person taps the button under the error.
  const heldFile = useRef<HeldFile | null>(null);
  const reportStage = useRef<ReportStage>('file');
  const [report, setReport] = useState<Report | null>(null);
  const setError = useCallback(
    (next: string | null) => {
      if (cancelled.current) return;
      setErrorRaw(next);
      const code = REPORTABLE.find((key) => s[key] === next);
      setReport(
        next && code && heldFile.current && reportStage.current !== 'save'
          ? { file: heldFile.current, stage: reportStage.current, code }
          : null,
      );
    },
    [s],
  );
  // What is known about the file being read, for a failure report: never its name or contents.
  const fileMeta = useRef<{ ext: string; size: string; kind: string }>({
    ext: 'none',
    size: 'unknown',
    kind: 'none',
  });
  /** A caught error: reported without its content, and shown as the most specific sentence. */
  const failed = useCallback(
    (stage: StatementStage, caught: unknown) => {
      const kind = classifyStatementError(stage, caught);
      // Only an unexplained failure (the generic sentence) offers "Send this file".
      reportStage.current = stage;
      reportScrubbed(safeErrorSummary(caught), 'statement.import', {
        stage,
        failure: kind,
        platform: Platform.OS,
        ...fileMeta.current,
      });
      setStage({ name: 'pick' });
      setError(statementErrorText(kind, s));
    },
    [s, setError, setStage],
  );
  const [plan, setPlan] = useState<StatementPlan | null>(null);
  // The rows behind the plan, kept so a changed currency can plan them again.
  const [planRows, setPlanRows] = useState<StatementRow[]>([]);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const [currency, setCurrency] = useState<string>(() => fallbackCurrency());
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // The file's table, kept for the one question a file can leave open: which way round its dates are.
  const [source, setSource] = useState<{ table: TableRead; order: ImportDateOrder } | null>(null);
  const [dateAmbiguous, setDateAmbiguous] = useState(false);
  // Typed on the password screen; cleared the moment it is used or abandoned.
  const [password, setPassword] = useState('');

  const today = todayIso();

  const existing = useMemo<ExistingExpense[]>(
    () =>
      ledger.txns
        .filter((txn) => txn.kind === 'expense')
        .map((txn) => ({
          id: txn.id,
          date: txn.date,
          currency: txn.currency,
          amount: txn.amount,
          description: txn.note ?? txn.category ?? '',
        })),
    [ledger.txns],
  );

  const reset = useCallback(() => {
    setStageRaw({ name: 'pick' });
    setErrorRaw(null);
    setReport(null);
    heldFile.current = null;
    setPassword('');
    setPlan(null);
    setTicked(new Set());
    setSource(null);
    setDateAmbiguous(false);
  }, []);

  /** For the chat: the rows' digest goes back to it, and this screen closes. */
  const handToChat = useCallback(
    (rows: StatementRow[], rowsCurrency: string) => {
      // Core's digest (the one the server reads); the category is the import's own guess.
      offerAttachment(
        buildStatementDigest(
          rows.map((r) => ({
            ...r,
            category: categoriseMerchant(r.description, region.country) ?? null,
          })),
          { name: fileName.current, currency: rowsCurrency },
        ),
      );
      setStage({ name: 'pick' });
      router.back();
    },
    [region.country, setStage],
  );

  /** Rows to the review step: merge with what Review already holds, then show. */
  const showPlan = useCallback(
    async (rows: StatementRow[], rowsCurrency: string | null) => {
      if (cancelled.current) return;
      if (rows.length === 0) {
        setError(s.errNothingFound);
        setStage({ name: 'pick' });
        return;
      }
      if (forAsk) {
        handToChat(rows, rowsCurrency ?? region.currency);
        return;
      }
      await smsDrafts.ensureLoaded(ownerId);
      if (cancelled.current) return;
      const draftKeys = new Set<string>();
      for (const draft of smsDrafts.openDrafts(ownerId)) {
        // Only drafts made from a bank message (legacy, cleared on launch); a
        // statement draft already in Review is not a "bank message match".
        if ((draft.parsed as { source?: unknown } | null)?.source !== 'sms') continue;
        const key = dedupeKeyOf(draft.parsed);
        if (key) draftKeys.add(key);
      }
      const cur = rowsCurrency ?? region.currency;
      const next = planStatementImport(rows, { currency: cur, draftKeys, existing });
      setCurrency(cur);
      setPlanRows(rows);
      setPlan(next);
      setTicked(new Set(next.items.filter((i) => i.ticked).map((i) => i.key)));
      setStage({ name: 'review' });
    },
    [setError, setStage, existing, ownerId, region.currency, s.errNothingFound, forAsk, handToChat],
  );

  const changeCurrency = useCallback(
    (code: string) => {
      setPickingCurrency(false);
      void showPlan(planRows, code);
    },
    [planRows, showPlan],
  );

  const readWithAi = useCallback(
    async (pages: StatementPageInput[]) => {
      reportStage.current = 'reader';
      trackFeature('statement_import');
      setStage({ name: 'working', label: s.reading });
      const outcome = await readStatementPages({
        pages,
        importId: randomId(),
        hints: {
          currency: region.currency,
          today,
          locale,
          country: region.country,
          bank: null,
          dateOrder: region.dateOrder,
        },
        call: callParseStatement,
        onProgress: (done, total) =>
          setStage({
            name: 'working',
            label: fill(s.readingPage, { done, total }),
          }),
      });
      if (!outcome.ok) {
        if (cancelled.current) return;
        if (outcome.reason === 'paid') {
          setFreeFirst(false);
          router.push('/settings/upgrade');
          setStage({ name: 'pick' });
          return;
        }
        if (outcome.reason === 'error') {
          // The server's status and code (fixed vocabularies), so "something went wrong" has a why.
          const detail = lastParseFailure();
          reportScrubbed(
            {
              name: 'ParseStatementError',
              code: detail?.code || null,
              message: `parse-statement ${detail?.status ?? 'no response'}`,
            },
            'statement.import',
            {
              stage: 'ai',
              failure: 'server',
              status: String(detail?.status ?? 'none'),
              platform: Platform.OS,
              ...fileMeta.current,
            },
          );
        }
        setError(failureText(outcome.reason, s));
        setStage({ name: 'pick' });
        return;
      }
      if (!paidPlan) {
        // The server has now spent the free one (and refunds it itself on a failed read).
        setFreeFirst(false);
        setUsedFreeFirst(true);
      }
      await showPlan(outcome.rows, outcome.currency);
    },
    [setError, setStage, setFreeFirst, locale, region, s, showPlan, today, paidPlan],
  );

  /** What was read on the phone, if anything, to the free preview, the plan, or the AI reader. */
  const finishRead = useCallback(
    async (
      read: LocalRead | null,
      failure: 'unknown_layout' | 'no_transactions' | null,
      aiPages: StatementPageInput[],
    ) => {
      if (forAsk) {
        // Read on the phone: straight to the chat, free on every plan.
        if (read) {
          if (read.rows.length === 0) {
            setStage({ name: 'pick' });
            setError(t.askV2.attachEmpty);
            return;
          }
          handToChat(read.rows, read.currency);
          return;
        }
        // Only the reader (Pro) can take it; Free is told so, and nothing is sent.
        if (!paidPlan || aiPages.length === 0 || aiPages.length > STATEMENT_MAX_PAGES * 4) {
          setStage({ name: 'pick' });
          setError(paidPlan ? s.errNothingFound : t.askV2.attachNeedsPro);
          return;
        }
        // The pages leave the phone for the chat: the chat's AI consent first.
        if (!(await ensureAiConsent(ownerId, askConsent, t))) {
          setStage({ name: 'pick' });
          setError(t.spacePrivacy.aiDeclined);
          return;
        }
        await readWithAi(aiPages);
        return;
      }
      // A file nothing can send to the reader (an OFX) cannot spend the free one: teaser.
      if (!isPaid || (!paidPlan && aiPages.length === 0)) {
        // Free: a teaser, read on this phone, never sent anywhere.
        if (!read) {
          setStage({ name: 'pick' });
          setError(failure === 'unknown_layout' ? s.errUnknown : s.errNothingFound);
          return;
        }
        const left = await statementPreviewsLeft();
        if (cancelled.current) return;
        if (left <= 0) {
          setStage({ name: 'pick' });
          setError(s.noPreviewsLeft);
          router.push('/settings/upgrade');
          return;
        }
        await spendStatementPreview();
        const preview = previewStatement(read.rows);
        setStage({
          name: 'preview',
          count: preview.count,
          spent: preview.spentMinor,
          first: [...preview.first],
          left: left - 1,
          currency: read.currency,
        });
        return;
      }

      if (read && paidPlan) {
        setSource(read.table ? { table: read.table, order: read.order } : null);
        setDateAmbiguous(read.ambiguous);
        await showPlan(read.rows, read.currency);
        return;
      }
      // Pro, and the layout is not one we read ourselves: the reader takes it.
      if (aiPages.length === 0 || aiPages.length > STATEMENT_MAX_PAGES * 4) {
        setStage({ name: 'pick' });
        setError(aiPages.length === 0 ? s.errNothingFound : s.errTooManyRows);
        return;
      }
      await readWithAi(aiPages);
    },
    [
      setError,
      setStage,
      isPaid,
      paidPlan,
      readWithAi,
      s,
      showPlan,
      forAsk,
      handToChat,
      t,
      ownerId,
      askConsent,
    ],
  );

  /** A PDF read (or not): to the password screen, an error, or the same road as any other file. */
  const afterPdf = useCallback(
    async (result: PdfReadResult) => {
      reportStage.current = 'pdf';
      if (!result.ok) {
        if (result.reason === 'password_needed' || result.reason === 'wrong_password') {
          setStage({ name: 'password', wrong: result.reason === 'wrong_password' });
          return;
        }
        setStage({ name: 'pick' });
        setError(result.reason === 'too_many_pages' ? s.errPdfTooManyPages : s.errUnreadable);
        return;
      }
      const scanned = result.pages.some((page) => page.kind === 'image');
      let read: LocalRead | null = null;
      let failure: 'unknown_layout' | 'no_transactions' | null = 'unknown_layout';
      // A page that is a picture cannot be read on the phone, and rows from the other
      // pages alone would be a statement with a hole in it: so a scan goes to the reader whole.
      if (!scanned) {
        const parsed = parseStatementText(
          result.pages.map((page) => (page.kind === 'text' ? page.text : '')),
          { today, order: region.dateOrder },
        );
        if (parsed.rows.length > 0) {
          read = {
            rows: parsed.rows,
            currency: region.currency,
            ambiguous: false,
            order: region.dateOrder,
            table: null,
          };
          failure = null;
        } else failure = parsed.unreadable > 0 ? 'unknown_layout' : 'no_transactions';
      }
      // For the reader: header and account numbers dropped from the text, scans as pictures.
      const masked = redactStatementText(
        result.pages.map((page) => (page.kind === 'text' ? page.text : '')),
      ).pages;
      const aiPages: StatementPageInput[] = [];
      result.pages.forEach((page, index) => {
        if (page.kind === 'image') {
          aiPages.push({
            kind: 'image',
            page: index + 1,
            base64: page.base64,
            mimeType: page.mimeType,
          });
        } else if ((masked[index] ?? '').trim() !== '') {
          aiPages.push({ kind: 'text', page: index + 1, text: masked[index]! });
        }
      });
      if (!isPaid && scanned && !forAsk) {
        // A scan can only be read by the reader, which is Pro.
        setStage({ name: 'pick' });
        setError(s.errFreePhoto);
        router.push('/settings/upgrade');
        return;
      }
      await finishRead(read, failure, aiPages);
    },
    [setError, setStage, finishRead, isPaid, region.currency, region.dateOrder, s, today, forAsk],
  );

  /** The password the person typed, used once and gone. */
  const submitPassword = useCallback(async () => {
    const typed = password;
    setPassword('');
    if (typed === '') return;
    cancelled.current = false;
    setStage({ name: 'working', label: s.reading });
    try {
      await afterPdf(await pdf.unlock(typed));
    } catch (caught) {
      failed('password', caught);
    }
  }, [setStage, afterPdf, password, pdf, s, failed]);

  const cancelReading = useCallback(() => {
    cancelled.current = true;
    pdf.cancel();
    setPassword('');
    reset();
  }, [pdf, reset]);

  const pickFile = useCallback(async () => {
    cancelled.current = false;
    heldFile.current = null;
    reportStage.current = 'file';
    setError(null);
    fileMeta.current = { ext: 'none', size: 'unknown', kind: 'none' };
    // The step under way, so a failure says where it happened.
    let step: StatementStage = 'pick';
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/comma-separated-values',
          'text/plain',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/octet-stream',
          'application/x-ofx',
          'application/vnd.intu.qfx',
          ...(PDF_READING_AVAILABLE ? ['application/pdf'] : []),
        ],
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) return;
      fileName.current = asset.name.replace(/\.[^.]+$/, '');

      const kind = statementFileKind(asset.name, asset.mimeType);
      fileMeta.current = {
        ext: fileExtension(asset.name),
        size: sizeBucket(asset.size),
        kind: kind ?? 'none',
      };
      if (kind === 'pdf' && !PDF_READING_AVAILABLE) {
        setError(s.pdfNotYet);
        return;
      }
      if (kind !== 'pdf' && kind !== 'csv' && kind !== 'xlsx' && kind !== 'ofx') {
        setError(s.errUnreadable);
        return;
      }
      if ((asset.size ?? 0) > STATEMENT_MAX_FILE_BYTES) {
        setError(s.errTooLarge);
        return;
      }

      setStage({ name: 'working', label: s.reading });
      step = 'read';
      const file = new FileSystem.File(asset.uri);
      const bytes = await file.bytes();
      try {
        if (file.exists) file.delete();
      } catch {
        // Best-effort cleanup; the bytes are already in memory.
      }

      heldFile.current =
        kind === 'xlsx' ? null : { name: asset.name, kind: kind === 'pdf' ? 'pdf' : kind, bytes };

      step = 'parse';
      if (kind === 'pdf') {
        if (!looksLikePdf(bytes)) {
          setStage({ name: 'pick' });
          setError(s.errPdfNotPdf);
          return;
        }
        step = 'pdf';
        await afterPdf(await pdf.read(bytes));
        return;
      }

      let read: LocalRead | null = null;
      let failure: 'unknown_layout' | 'no_transactions' | null = null;
      let table: TableRead | null = null;

      reportStage.current = 'parse';
      if (kind === 'ofx') {
        const ofx = parseOfx(decodeBytes(bytes).text, region.currency as never);
        if (ofx.ok) {
          read = {
            rows: ofx.rows,
            currency: ofx.currency,
            ambiguous: false,
            order: region.dateOrder,
            table: null,
          };
        } else failure = ofx.reason === 'not_ofx' ? 'unknown_layout' : 'no_transactions';
      } else {
        try {
          reportStage.current = 'file';
          table = tableFromBytes(bytes, asset.name, asset.mimeType).table;
          reportStage.current = 'parse';
          // A spreadsheet is sent, if at all, as its cells: the phone cannot redact the zip.
          if (kind === 'xlsx')
            heldFile.current = { name: asset.name, kind: 'xlsx', cells: table.rows };
        } catch (caught) {
          setStage({ name: 'pick' });
          if (caught instanceof GroupImportFileError) {
            setError(
              caught.failure === 'too_large'
                ? s.errTooLarge
                : caught.failure === 'empty'
                  ? s.errEmpty
                  : caught.failure === 'too_many_rows'
                    ? s.errTooManyRows
                    : s.errUnreadable,
            );
          } else setError(s.errUnreadable);
          return;
        }
        // An OFX saved under a .csv name is still OFX.
        if (looksLikeOfx(decodeBytes(bytes.subarray(0, 4096)).text)) {
          heldFile.current = { name: asset.name, kind: 'ofx', bytes };
          setStage({ name: 'pick' });
          setError(s.errUnreadable);
          return;
        }
        const parsed = parseStatementTable(table, { today, country: region.country });
        if (parsed.ok) {
          read = {
            rows: parsed.rows,
            currency: parsed.currency,
            ambiguous: parsed.dateAmbiguous,
            order: parsed.dateOrder ?? region.dateOrder,
            table,
          };
        } else failure = parsed.reason;
      }

      const aiPages = table ? tableToPages(table.rows) : [];
      step = 'finish';
      await finishRead(read, failure, aiPages);
    } catch (caught) {
      failed(step, caught);
    }
  }, [setError, setStage, afterPdf, finishRead, pdf, region, s, today, failed]);

  const pickPhoto = useCallback(async () => {
    cancelled.current = false;
    heldFile.current = null;
    reportStage.current = 'file';
    setError(null);
    fileName.current = '';
    fileMeta.current = { ext: 'none', size: 'unknown', kind: 'image' };
    if (forAsk && !paidPlan) {
      setError(t.askV2.attachNeedsPro);
      return;
    }
    if (!isPaid) {
      setError(s.errFreePhoto);
      router.push('/settings/upgrade');
      return;
    }
    try {
      const image = await pickReceiptImage();
      if (!image) return;
      if (forAsk && !(await ensureAiConsent(ownerId, askConsent, t))) {
        setError(t.spacePrivacy.aiDeclined);
        return;
      }
      const mimeType =
        image.mimeType === 'image/png' || image.mimeType === 'image/webp'
          ? image.mimeType
          : 'image/jpeg';
      heldFile.current = {
        name: 'photo',
        kind: 'image',
        bytes: base64ToBytes(image.base64),
        imageMime: mimeType,
      };
      await readWithAi([{ kind: 'image', page: 1, base64: image.base64, mimeType }]);
    } catch (caught) {
      failed('photo', caught);
    }
  }, [setError, isPaid, readWithAi, s, forAsk, paidPlan, t, ownerId, askConsent, failed]);

  /** The person says the dates run the other way: read the same table again. */
  const switchOrder = useCallback(async () => {
    if (!source) return;
    const order = otherOrder(source.order);
    const parsed = parseStatementTable(source.table, { today, country: region.country, order });
    if (!parsed.ok) return;
    setSource({ table: source.table, order });
    setDateAmbiguous(true);
    await showPlan(parsed.rows, parsed.currency);
  }, [region.country, showPlan, source, today]);

  const toggle = useCallback((key: string) => {
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const shown = useMemo(
    () =>
      plan
        ? plan.items.filter((i) => i.status !== 'merged_sms' && i.status !== 'duplicate_in_file')
        : [],
    [plan],
  );
  const allTicked = shown.length > 0 && shown.every((i) => ticked.has(i.key));
  const toggleAll = useCallback(() => {
    setTicked(allTicked ? new Set() : new Set(shown.map((i) => i.key)));
  }, [allTicked, shown]);

  const save = useCallback(async () => {
    if (!plan || !ownerId) return;
    reportStage.current = 'save';
    setStage({ name: 'saving' });
    try {
      const result = await applyStatementPlan(
        plan,
        ticked,
        { currency, today, targetGroupId: space ?? null },
        {
          ownerId,
          drafts: smsDrafts,
          idFor: (key) => smsCaptureId(ownerId, key),
          now: () => new Date().toISOString(),
        },
      );
      setStage({
        name: 'done',
        added: result.added,
        enriched: result.enriched,
        skipped: plan.summary.duplicatesSkipped,
      });
    } catch {
      setStage({ name: 'review' });
      setError(s.errGeneric);
    }
  }, [setError, setStage, currency, ownerId, plan, s.errGeneric, space, ticked, today]);

  const ink = theme.color.text;

  const noteFor = (item: StatementItem): string | null => {
    if (item.flags.includes('balance_mismatch')) return s.noteBalance;
    if (item.flags.includes('low_confidence')) return s.noteLow;
    if (item.flags.includes('bad_date')) return s.noteNoDate;
    if (item.status === 'likely_duplicate') return s.noteLikelyDup;
    if (item.status === 'possible_duplicate') return s.notePossibleDup;
    return null;
  };

  // -- Stages ---------------------------------------------------------------

  const header = (
    <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.md }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
          onPress={() => router.back()}
          hitSlop={6}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="close" size={iconSize.lg} color={ink} />
        </Pressable>
        <Text variant="title" style={{ flex: 1, fontWeight: '800' }} numberOfLines={1}>
          {s.title}
        </Text>
      </Row>
      {/* On the review list the error sits by the pinned Add button instead. */}
      {error && stage.name !== 'review' ? <Callout tone="negative">{error}</Callout> : null}
      {error && report && stage.name === 'pick' ? (
        <ImportReportButton
          source="statement"
          file={report.file}
          errorStage={report.stage}
          errorCode={report.code}
          errorMessage={STRINGS_BY_LANGUAGE.en.statementImport[report.code]}
        />
      ) : null}
    </View>
  );

  if (stage.name === 'password') {
    return (
      <Screen edges={['top']}>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.lg,
          }}
        >
          {header}
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="title" style={{ fontWeight: '800' }}>
              {s.passwordTitle}
            </Text>
            <Text tone="muted">{s.passwordHint}</Text>
          </View>
          {stage.wrong ? <Callout tone="negative">{s.wrongPassword}</Callout> : null}
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            textContentType="none"
            accessibilityLabel={s.passwordLabel}
            placeholder={s.passwordLabel}
            placeholderTextColor={theme.color.textFaint}
            returnKeyType="done"
            onSubmitEditing={() => void submitPassword()}
            style={{
              borderWidth: 1,
              borderColor: theme.color.border,
              borderRadius: theme.radius.lg,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: Platform.OS === 'ios' ? theme.spacing.md : theme.spacing.sm,
              fontSize: 16,
              color: theme.color.text,
              backgroundColor: theme.color.surface,
            }}
          />
          <Button
            label={s.passwordSubmit}
            disabled={password === ''}
            onPress={() => void submitPassword()}
          />
          <Button label={t.common.cancel} variant="ghost" onPress={cancelReading} />
        </View>
      </Screen>
    );
  }

  if (stage.name === 'working' || stage.name === 'saving') {
    return (
      <Screen edges={['top']}>
        <View style={{ paddingHorizontal: theme.spacing.xl }}>{header}</View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <ActivityIndicator color={theme.color.brand} />
          <Text tone="muted">{stage.name === 'working' ? stage.label : t.common.loading}</Text>
          {/* Saving is never cancelled: stopping halfway would leave some rows saved. */}
          {stage.name === 'working' ? (
            <Button label={t.common.cancel} variant="ghost" onPress={cancelReading} />
          ) : null}
        </View>
      </Screen>
    );
  }

  if (stage.name === 'pick') {
    return (
      <Screen edges={['top']}>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.lg,
          }}
        >
          {header}
          <Text tone="muted">{s.intro}</Text>
          <Card style={{ gap: theme.spacing.sm }}>
            <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
              <Ionicons
                name="shield-checkmark-outline"
                size={iconSize.md}
                color={theme.color.brand}
              />
              <Text style={{ flex: 1 }}>{s.consent}</Text>
            </Row>
          </Card>
          <Button label={s.chooseFile} onPress={() => void pickFile()} />
          <Button label={s.choosePhoto} variant="secondary" onPress={() => void pickPhoto()} />
          <Text variant="caption" tone="muted">
            {s.supported}
          </Text>
          {!PDF_READING_AVAILABLE ? (
            <Text variant="caption" tone="muted">
              {s.pdfNotYet}
            </Text>
          ) : null}
          {note ? (
            <Text variant="caption" tone="muted">
              {note}
            </Text>
          ) : null}
        </View>
      </Screen>
    );
  }

  if (stage.name === 'preview') {
    return (
      <Screen edges={['top']}>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.lg,
          }}
        >
          {header}
          <Text variant="title">
            {fill(s.previewHeading, {
              n: stage.count,
              amount: format(money(stage.spent, stage.currency as never), { locale }),
            })}
          </Text>
          <Card padded={false}>
            {stage.first.map((row, index) => (
              <Row
                key={index}
                style={{
                  padding: theme.spacing.md,
                  gap: theme.spacing.md,
                  alignItems: 'center',
                }}
              >
                <Text style={{ flex: 1 }} numberOfLines={1}>
                  {draftDescription(row.description)}
                </Text>
                <MoneyText
                  amount={BigInt(row.amount)}
                  currency={stage.currency as never}
                  locale={locale}
                  variant="body"
                />
              </Row>
            ))}
          </Card>
          <Text tone="muted">{s.previewLocked}</Text>
          <Text variant="caption" tone="muted">
            {fill(s.previewsLeft, { n: stage.left })}
          </Text>
          <Button label={s.unlock} onPress={() => router.push('/settings/upgrade')} />
          <Button label={s.another} variant="ghost" onPress={reset} />
        </View>
      </Screen>
    );
  }

  if (stage.name === 'done') {
    return (
      <Screen edges={['top']}>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.lg,
          }}
        >
          {header}
          <Callout tone="positive">{fill(s.added, { n: stage.added })}</Callout>
          {stage.enriched > 0 ? (
            <Text tone="muted">{fill(s.enriched, { n: stage.enriched })}</Text>
          ) : null}
          <Text tone="muted">
            {fill(s.summary, { added: stage.added, skipped: stage.skipped })}
          </Text>
          {usedFreeFirst ? (
            <Button
              label={s.freeFirstUpsell}
              variant="secondary"
              onPress={() => router.push('/settings/upgrade')}
            />
          ) : null}
          <Button label={s.openReview} onPress={() => router.replace('/captures')} />
          <Button label={s.another} variant="ghost" onPress={reset} />
        </View>
      </Screen>
    );
  }

  // Review.
  type Entry =
    { kind: 'heading'; key: string; text: string } | { kind: 'row'; item: StatementItem };
  const entries: Entry[] = [];
  const out = shown.filter((i) => i.section === 'out');
  const into = shown.filter((i) => i.section === 'in');
  if (out.length > 0) entries.push({ kind: 'heading', key: 'out', text: s.moneyOut });
  for (const item of out) entries.push({ kind: 'row', item });
  if (into.length > 0) entries.push({ kind: 'heading', key: 'in', text: s.moneyIn });
  for (const item of into) entries.push({ kind: 'row', item });

  const chosen = shown.filter((i) => ticked.has(i.key)).length;
  const listState = { ticked, theme };

  return (
    <Screen edges={['top']}>
      <FlashList
        // Sort, filter and search swap rows under a scrolled list; FlashList v2's
        // default anchoring then chases a row and scrolls the screen away.
        maintainVisibleContentPosition={{ disabled: true }}
        data={entries}
        keyExtractor={(entry) =>
          entry.kind === 'heading' ? entry.key : entry.item.key + entry.item.row.index
        }
        getItemType={(entry) => entry.kind}
        extraData={listState}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing.xl,
        }}
        ListHeaderComponent={
          <View style={{ gap: theme.spacing.sm }}>
            {header}
            {plan ? (
              <Text tone="muted">
                {fill(s.summary, {
                  added: plan.summary.added,
                  skipped: plan.summary.duplicatesSkipped,
                })}
              </Text>
            ) : null}
            {dateAmbiguous && source ? (
              <Callout tone="warning">
                {fill(s.dateAmbiguous, {
                  order: source.order === 'dmy' ? s.orderDmy : s.orderMdy,
                })}
              </Callout>
            ) : null}
            {dateAmbiguous && source ? (
              <Button
                label={fill(s.readAsOther, {
                  order: otherOrder(source.order) === 'dmy' ? s.orderDmy : s.orderMdy,
                })}
                variant="secondary"
                onPress={() => void switchOrder()}
              />
            ) : null}
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Button
                label={fill(s.currencyChange, { code: currency })}
                variant="ghost"
                onPress={() => setPickingCurrency(true)}
              />
              <Button
                label={allTicked ? s.untickAll : s.tickAll}
                variant="ghost"
                onPress={toggleAll}
              />
            </Row>
          </View>
        }
        renderItem={({ item: entry }) => {
          if (entry.kind === 'heading') {
            return (
              <Text
                variant="micro"
                tone="muted"
                style={{
                  marginTop: theme.spacing.md,
                  marginBottom: theme.spacing.xs,
                }}
              >
                {entry.text}
              </Text>
            );
          }
          const { item } = entry;
          const on = ticked.has(item.key);
          const note = noteFor(item);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(item.key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
              }}
            >
              <Ionicons
                name={on ? 'checkbox' : 'square-outline'}
                size={iconSize.lg}
                color={on ? theme.color.brand : theme.color.textMuted}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1}>{draftDescription(item.row.description)}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {item.row.date ?? ''}
                  {note ? `  ·  ${note}` : ''}
                </Text>
              </View>
              <MoneyText
                amount={BigInt(item.row.amount)}
                currency={currency as never}
                locale={locale}
                variant="body"
              />
            </Pressable>
          );
        }}
      />
      {/* Pinned: after hundreds of rows the button must not be the last thing. */}
      <View
        style={{
          gap: theme.spacing.md,
          paddingTop: theme.spacing.md,
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
          borderTopWidth: 1,
          borderTopColor: theme.color.border,
          backgroundColor: theme.color.bg,
        }}
      >
        {error ? <Callout tone="negative">{error}</Callout> : null}
        <Button
          label={fill(s.add, { n: chosen })}
          disabled={chosen === 0}
          onPress={() => void save()}
        />
      </View>
      {pickingCurrency ? (
        <CurrencySheet
          value={currency}
          onPick={changeCurrency}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}
      {forAsk ? (
        <AiConsentSheet
          visible={consentOpen}
          onAllow={() => answerConsent(true)}
          onNotNow={() => answerConsent(false)}
        />
      ) : null}
    </Screen>
  );
}
