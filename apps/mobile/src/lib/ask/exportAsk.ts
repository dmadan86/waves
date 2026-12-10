/**
 * "Give me this in Excel", "send as PDF", "export my kid expenses to excel",
 * "download all expenses this year as pdf": an export asked in the chat. Read
 * on the phone (no model, no network), the rows are the ones the question (or,
 * for "this"/"that", the previous answer) is about, and the file is an .xlsx
 * (SheetJS, pure JS) or an HTML page printed to PDF, the same tools the other
 * exports use. The ad/credit gate and the share sheet belong to the caller.
 *
 * Pure.
 */

import * as XLSX from 'xlsx';

import { money, spendRows, toMajorString, withPeriod, type SpendQuery } from '@waves/core';

import { escapeHtml } from '@/data/groupExportHtml';
import type { AskV2Strings } from '@/i18n/askV2';
import { groupExpensesForViewer, periodPhrase } from '@/lib/assistantAnswers';

import type { AskData } from './answer';
import { kidsSpendRows } from './records';
import type { AskExportAsk, AskExportFormat, AskRequest } from './types';

const XLSX_WORDS = /\b(?:excel|xlsx|xls|spreadsheets?|sheets?|csv)\b|एक्सेल|எக்செல்|إكسل/iu;
const PDF_WORDS = /\bpdf\b|पीडीएफ|பிடிஎஃப்/iu;
const EXPORT_VERB =
  /\b(?:export|download|send|share|give|get|make|create|save|email|mail|as|in|into|to)\b/iu;
const FILLER =
  /\b(?:export|download|send|share|give|get|make|create|save|email|mail|me|my|as|an?|in|into|to|the|of|file|format|please|pls|can|could|would|you|excel|xlsx|xls|spreadsheets?|sheets?|csv|pdf|report)\b/giu;
const DEICTIC = /^(?:this|that|it|these|those|above|same|them)$/iu;
const KIDS = /\b(?:kids?|child(?:ren)?|school|tuition)\b/iu;

/**
 * An export request, or null when the text does not ask for a file. `read`
 * turns the rest of the sentence into a request (the chat's own question
 * reader); "this"/"that"/nothing left means the previous answer (null request).
 */
export function readExport(
  text: string,
  read: (rest: string) => AskRequest | null,
): AskExportAsk | null {
  const said = text.trim();
  if (!said) return null;
  const xlsx = XLSX_WORDS.test(said);
  const pdf = PDF_WORDS.test(said);
  if ((!xlsx && !pdf) || !EXPORT_VERB.test(said)) return null;
  // Both named ("excel or pdf"): the spreadsheet, the one with every column.
  const format: AskExportFormat = xlsx ? 'xlsx' : 'pdf';
  const rest = said
    .replace(FILLER, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rest || rest.split(' ').every((w) => DEICTIC.test(w))) return { format, request: null };
  if (KIDS.test(rest)) return { format, request: { kind: 'kids', spend: true } };
  const asked = read(`all expenses ${rest.replace(/\b(?:all|every|expenses?|spends?)\b/giu, ' ')}`);
  return { format, request: asked ? exportableRequest(asked) : null };
}

/**
 * The rows-shaped request behind an answer: any spend question becomes the list
 * of its rows, kids stays kids' spending. Null for an answer that has no rows
 * to export (balances, a licence date).
 */
export function exportableRequest(request: AskRequest | null): AskRequest | null {
  if (!request) return null;
  switch (request.kind) {
    case 'spend':
    case 'where':
    case 'list':
      return { kind: 'list', query: { ...request.query, metric: 'sum' } };
    case 'kids':
      return { kind: 'kids', spend: true };
    default:
      return null;
  }
}

/** The request of the latest answer that has rows, for "export this". */
export function previousExportable(requests: readonly (AskRequest | null)[]): AskRequest | null {
  for (let i = requests.length - 1; i >= 0; i--) {
    const r = exportableRequest(requests[i] ?? null);
    if (r) return r;
  }
  return null;
}

export interface AskExportRow {
  date: string;
  description: string;
  /** The group's name, or "Personal". */
  where: string;
  category: string;
  minor: bigint;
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

/** The period an export covers, for the file's title and the card. */
export function exportQuery(request: AskRequest, today: string): SpendQuery {
  return request.kind === 'list' || request.kind === 'spend' || request.kind === 'where'
    ? request.query
    : thisYear(today);
}

/** The rows a request exports, newest first. Exactly what the chat's own answer read. */
export function exportRows(request: AskRequest, data: AskData, personal: string): AskExportRow[] {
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

/** The period in words ("this year"), for the card and the file's title. */
export function exportWhen(request: AskRequest, data: AskData): string {
  return periodPhrase(exportQuery(request, data.answer.today), data.answer);
}

const major = (minor: bigint, currency: string): number =>
  Number(toMajorString(money(minor, currency)));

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

/** A printable page of the rows, totals per currency on top. */
export function exportHtml(
  rows: readonly AskExportRow[],
  s: AskV2Strings,
  opts: {
    title: string;
    generatedOn: string;
    dir: 'ltr' | 'rtl';
    money: (minor: bigint, currency: string) => string;
  },
): string {
  const totals = new Map<string, bigint>();
  for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0n) + r.minor);
  const total = [...totals].map(([c, v]) => escapeHtml(opts.money(v, c))).join(' · ');
  const body = rows
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.description)}</td>` +
        `<td>${escapeHtml(r.where)}</td><td>${escapeHtml(r.category)}</td>` +
        `<td class="n">${escapeHtml(opts.money(r.minor, r.currency))}</td></tr>`,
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
