/**
 * "Give me this in Excel", "send as PDF", "export my kid expenses to excel",
 * "download all expenses this year as pdf": an export asked in the chat. Read
 * on the phone (no model, no network), the rows are the ones the question (or,
 * for "this"/"that", the previous answer) is about, and the file is an .xlsx
 * (SheetJS, pure JS) or an HTML page printed to PDF, the same tools the other
 * exports use. The ad/credit gate and the share sheet belong to the caller.
 *
 * Only an explicit ask is an export: an export verb with the format as its
 * object ("export ... to excel", "send the pdf"), or "in/as/to <format>". A
 * format word that names a thing bought ("Excel courses", "PDF editor",
 * "spent on Sheets") is a spend question, not a file.
 *
 * Pure.
 */

import * as XLSX from 'xlsx';

import { money, spendRows, toMajorString, withPeriod, type SpendQuery } from '@waves/core';

import { escapeHtml } from '@/data/groupExportHtml';
import type { AskV2Strings } from '@/i18n/askV2';
import { groupExpensesForViewer, periodPhrase } from '@/lib/assistantAnswers';

import type { AskData } from './answer';
import { kidsSpendRows, recordsCard } from './records';
import type {
  AskExportAsk,
  AskExportFormat,
  AskExportTarget,
  AskMessage,
  AskRequest,
} from './types';

/** A Latin format word, with the word after it (to tell "excel file" from "Excel courses"). */
const FORMAT_WORD = /\b(excel|xlsx|xls|spreadsheets?|sheets?|csv|pdf)\b(?:\s+([\p{L}\p{N}]+))?/giu;
/** The same words in Hindi, Tamil and Arabic script. */
const FORMAT_XLSX_LOCAL = /एक्सेल|எக்செல்|إكسل/u;
const FORMAT_PDF_LOCAL = /पीडीएफ|பிடிஎஃப்/u;
/** Words that may follow a format that is still the thing asked for ("excel file of ..."). */
const FORMAT_TAIL =
  /^(?:file|files|format|sheet|sheets|please|pls|too|also|now|report|doc|document|version|copy|of|for|with|from|me|instead|again|and|or)$/iu;
/** The format is a thing bought when it follows these ("spent on Sheets", "paid for Excel"). */
const BOUGHT_BEFORE =
  /\b(?:on|for|at|from|bought|buy|renew(?:ed)?)\s+(?:the\s+|my\s+|a\s+|an\s+)?$/iu;
/** "in excel", "as a pdf", "to a spreadsheet", "into csv": the format is the object. */
const AS_FORMAT_BEFORE = /\b(?:in|as|to|into)\s+(?:an?\s+|the\s+|my\s+)?$/iu;
const EXPORT_VERB =
  /\b(?:export|download|send|share|save|email|mail)\b|\b(?:give|get|make)\s+(?:me|us|it|this|that)\b|भेज|डाउनलोड|एक्सपोर्ट|அனுப்ப|பதிவிறக்க|أرسل|صدّر|نزّل|حمّل/iu;
/** "एक्सेल में", "எக்செல்லில்", "بصيغة": a local-script format as the object. */
const LOCAL_AS = /में|லில்|ஆக|بصيغة|كملف/u;
/** "give me", "send us": the asker, not what is asked about ("who owes me" keeps its "me"). */
const ASK_ME = /\b(?:give|get|send|make|email|mail|share)\s+(?:me|us)\b/giu;
const FILLER =
  /\b(?:export|download|send|share|give|get|make|create|save|email|mail|my|as|an?|in|into|to|the|of|file|format|please|pls|can|could|would|you|excel|xlsx|xls|spreadsheets?|sheets?|csv|pdf|report|instead|again)\b/giu;
const DEICTIC = /^(?:this|that|it|these|those|above|same|them)$/iu;
const KIDS = /\b(?:kids?|child(?:ren)?|school|tuition)\b/iu;

/**
 * The file format the sentence asks for, or null when it asks for none. A
 * format word counts only as the object of an export: after "in/as/to", or
 * with an export verb in the sentence; never as the name of something bought
 * ("spent on Sheets") or when a noun of its own follows ("Excel courses").
 */
export function exportFormat(text: string): AskExportFormat | null {
  const verb = EXPORT_VERB.test(text);
  let found: AskExportFormat | null = null;
  for (const m of text.matchAll(FORMAT_WORD)) {
    const before = text.slice(0, m.index);
    const next = m[2];
    if (next && !FORMAT_TAIL.test(next)) continue;
    if (BOUGHT_BEFORE.test(before)) continue;
    if (!verb && !AS_FORMAT_BEFORE.test(before)) continue;
    // Both named ("excel or pdf"): the spreadsheet, the one with every column.
    if (!/^pdf$/iu.test(m[1]!)) return 'xlsx';
    found = 'pdf';
  }
  if (found) return found;
  if (verb || LOCAL_AS.test(text)) {
    if (FORMAT_XLSX_LOCAL.test(text)) return 'xlsx';
    if (FORMAT_PDF_LOCAL.test(text)) return 'pdf';
  }
  return null;
}

/**
 * An export request, or null when the text does not ask for a file. `read`
 * turns the rest of the sentence into a request (the chat's own question
 * reader). "this"/"that"/nothing left means the previous answer (`deictic`);
 * anything else is read, and a reading with no rows (a balance) is null.
 */
export function readExport(
  text: string,
  read: (rest: string) => AskRequest | null,
): AskExportAsk | null {
  const said = text.trim();
  if (!said) return null;
  const format = exportFormat(said);
  if (!format) return null;
  const rest = said
    .replace(ASK_ME, ' ')
    .replace(FILLER, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rest || rest.split(' ').every((w) => DEICTIC.test(w)))
    return { format, request: null, deictic: true };
  if (KIDS.test(rest)) return { format, request: { kind: 'kids', spend: true }, deictic: false };
  const direct = read(rest);
  if (direct) return { format, request: exportableRequest(direct), deictic: false };
  // Words the readers miss on their own ("food", "Goa trip") still narrow a list of expenses;
  // words that change nothing about that list (a balance, "who owes") are not a list at all.
  const plain = read('all expenses');
  const asked = read(`all expenses ${rest.replace(/\b(?:all|every|expenses?|spends?)\b/giu, ' ')}`);
  const narrowed = asked && JSON.stringify(asked) !== JSON.stringify(plain);
  return { format, request: narrowed ? exportableRequest(asked) : null, deictic: false };
}

/**
 * The request an export reads: any spend question becomes the list of its
 * rows; kids, the records (renewals, licence, loans, subscriptions, dates) and
 * upcoming bills are their own small tables. Null for an answer with no rows
 * (a balance, a person, a group).
 */
export function exportableRequest(request: AskRequest | null): AskRequest | null {
  if (!request) return null;
  switch (request.kind) {
    case 'spend':
    case 'where':
    case 'list':
      return { kind: 'list', query: { ...request.query, metric: 'sum' } };
    case 'kids':
    case 'renewals':
    case 'licence':
    case 'loans':
    case 'subscriptions':
    case 'dates':
    case 'upcoming':
      return request;
    default:
      return null;
  }
}

/**
 * What "export this" exports: the immediately previous answer, whatever made
 * it. Its rows when it was read on the phone, the figures when the model
 * answered with some, the same file again after an export. `cant` when that
 * answer has nothing to export (a balance, a model answer in words only);
 * `none` when there is no answer yet.
 */
export function previousExport(messages: readonly AskMessage[]): AskExportTarget | 'cant' | 'none' {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== 'answer') continue;
    if (m.card.kind === 'export') return m.card.target;
    if (m.card.kind === 'ai')
      return m.card.answer.facts.length ? { kind: 'facts', facts: m.card.answer.facts } : 'cant';
    const request = exportableRequest(m.request);
    return request ? { kind: 'request', request } : 'cant';
  }
  return 'none';
}

export interface AskExportRow {
  date: string;
  description: string;
  /** The group's name, or "Personal". */
  where: string;
  category: string;
  /** Null when the row has no amount (a licence, a renewal with no premium saved). */
  minor: bigint | null;
  currency: string;
}

function categoryName(key: string | null, label: string | null | undefined, data: AskData): string {
  if (!key) return label ?? data.strings.uncategorised;
  return (
    data.answer.categoryNames[key] ??
    data.answer.data.catalog.find((c) => c.key === key)?.label ??
    label ??
    key
  );
}

function thisYear(today: string): SpendQuery {
  return withPeriod(
    { metric: 'sum', period: { from: today, to: today }, periodKey: 'today', assumedPeriod: false },
    'thisYear',
    today,
  );
}

const isSpend = (
  request: AskRequest,
): request is Extract<AskRequest, { kind: 'list' | 'spend' | 'where' }> =>
  request.kind === 'list' || request.kind === 'spend' || request.kind === 'where';

/** The period an export covers, or null for a table that has none (records, a model's figures). */
export function exportQuery(target: AskExportTarget, today: string): SpendQuery | null {
  if (target.kind !== 'request') return null;
  const { request } = target;
  if (isSpend(request)) return request.query;
  return request.kind === 'kids' && request.spend ? thisYear(today) : null;
}

/** Every row of a record answer (the chat shows the first few), soonest first. */
function recordRows(request: AskRequest, data: AskData, personal: string): AskExportRow[] {
  if (request.kind === 'upcoming')
    return [...data.bills]
      .sort((a, b) => a.inDays - b.inDays || (a.key < b.key ? -1 : 1))
      .map((b) => ({
        date: b.date,
        description: b.title,
        where: personal,
        category: '',
        minor: b.amount,
        currency: b.currency,
      }));
  const rows: AskExportRow[] = [];
  // Open loans have no date: listed first, what I owe negative, what is owed to me positive.
  if (request.kind === 'loans')
    for (const l of data.records?.loans ?? [])
      if (l.outstanding > 0n)
        rows.push({
          date: '',
          description: l.counterpart,
          where: personal,
          category: '',
          minor: l.direction === 'borrowed' ? -l.outstanding : l.outstanding,
          currency: l.currency,
        });
  const card = recordsCard(request, data, Number.MAX_SAFE_INTEGER);
  if (card.kind === 'dated')
    for (const r of card.rows)
      rows.push({
        date: r.date,
        description: r.title,
        where: personal,
        category: '',
        minor: r.minor === null ? null : BigInt(r.minor),
        currency: r.currency,
      });
  return rows;
}

/**
 * The rows an export holds. Spending newest first, exactly what the chat's
 * own answer read; a record table soonest first; a model answer's figures as
 * it gave them.
 */
export function exportRows(
  target: AskExportTarget,
  data: AskData,
  personal: string,
): AskExportRow[] {
  if (target.kind === 'facts')
    return target.facts.map((f) => ({
      date: '',
      description: f.label,
      where: '',
      category: '',
      minor: BigInt(f.amountMinor),
      currency: f.currency,
    }));
  const { request } = target;
  if (!(isSpend(request) || (request.kind === 'kids' && request.spend)))
    return recordRows(request, data, personal);
  let rows: AskExportRow[];
  if (request.kind === 'kids') {
    const q = thisYear(data.answer.today);
    rows = kidsSpendRows(
      data.answer.data.txns,
      data.answer.data.catalog,
      q.period.from,
      q.period.to,
    ).map((t) => ({
      date: t.date,
      description: t.note?.trim() || categoryName(t.category, null, data),
      where: personal,
      category: categoryName(t.category, null, data),
      minor: t.amount,
      currency: t.currency,
    }));
  } else if (request.kind === 'list' || request.kind === 'spend' || request.kind === 'where') {
    const query: SpendQuery = { ...request.query, metric: 'sum' };
    rows = spendRows(
      query,
      { txns: data.answer.data.txns, budgets: data.answer.data.budgets },
      groupExpensesForViewer(data.answer.data.groups),
      { catalog: data.answer.data.catalog },
    ).map((r) => ({
      date: r.date,
      description: r.description,
      where: r.groupName ?? personal,
      category: categoryName(r.category, r.categoryLabel, data),
      minor: r.minor,
      currency: r.currency,
    }));
  } else rows = [];
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** The period in words ("this year"), for the card and the file's title; null when it has none. */
export function exportWhen(target: AskExportTarget, data: AskData): string | null {
  const query = exportQuery(target, data.answer.today);
  return query ? periodPhrase(query, data.answer) : null;
}

/** Whether a total on top means anything: only for spending (not loans both ways, not dates). */
export function exportHasTotal(target: AskExportTarget): boolean {
  return exportQuery(target, '1970-01-01') !== null;
}

const major = (minor: bigint | null, currency: string): number | string =>
  minor === null ? '' : Number(toMajorString(money(minor, currency)));

/** One sheet: a header row, then each row with a summable amount beside its currency code. */
export function exportWorkbook(rows: readonly AskExportRow[], s: AskV2Strings): XLSX.WorkBook {
  const sheet = [
    [s.colDate, s.colDescription, s.colWhere, s.colCategory, s.colAmount, s.colCurrency],
    ...rows.map((r) => [
      r.date,
      r.description,
      r.where,
      r.category,
      major(r.minor, r.currency),
      r.currency,
    ]),
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheet), s.sheetName.slice(0, 31));
  return workbook;
}

/** A printable page of the rows, with totals per currency on top when they mean something. */
export function exportHtml(
  rows: readonly AskExportRow[],
  s: AskV2Strings,
  opts: {
    title: string;
    generatedOn: string;
    dir: 'ltr' | 'rtl';
    money: (minor: bigint, currency: string) => string;
    /** Totals per currency on top (spending only). */
    total: boolean;
  },
): string {
  const totals = new Map<string, bigint>();
  if (opts.total)
    for (const r of rows)
      if (r.minor !== null) totals.set(r.currency, (totals.get(r.currency) ?? 0n) + r.minor);
  const total = [...totals].map(([c, v]) => escapeHtml(opts.money(v, c))).join(' · ');
  const body = rows
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.description)}</td>` +
        `<td>${escapeHtml(r.where)}</td><td>${escapeHtml(r.category)}</td>` +
        `<td class="n">${r.minor === null ? '' : escapeHtml(opts.money(r.minor, r.currency))}</td></tr>`,
    )
    .join('');
  return (
    `<!doctype html><html dir="${opts.dir}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><style>` +
    `body{font-family:-apple-system,Roboto,sans-serif;font-size:11px;color:#111;margin:24px}` +
    `h1{font-size:18px;margin:0 0 4px}.m{color:#555;margin-bottom:12px}` +
    `table{width:100%;border-collapse:collapse}th,td{padding:5px 4px;border-bottom:1px solid #ddd;text-align:start}` +
    `td.n{text-align:end;white-space:nowrap}tr{page-break-inside:avoid}` +
    `</style></head><body><h1>${escapeHtml(opts.title)}</h1>` +
    `<div class="m">${escapeHtml(s.generatedOn)} ${escapeHtml(opts.generatedOn)}</div>` +
    `<div class="m">${total}</div><table><tr><th>${escapeHtml(s.colDate)}</th>` +
    `<th>${escapeHtml(s.colDescription)}</th><th>${escapeHtml(s.colWhere)}</th>` +
    `<th>${escapeHtml(s.colCategory)}</th><th>${escapeHtml(s.colAmount)}</th></tr>${body}</table></body></html>`
  );
}

/** A file name safe on every share target. */
export function exportFileName(format: AskExportFormat, today: string): string {
  return `waves-ask-${today}.${format}`;
}
