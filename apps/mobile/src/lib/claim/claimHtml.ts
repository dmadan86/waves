import { format, money } from '@waves/core';

import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { escapeHtml } from '@/data/groupExportHtml';
import type { Claim, ClaimLine } from './claim';
import { DEFAULT_CLAIM_TEMPLATE, type ClaimTemplateId } from './claimTemplates';

export interface ClaimLabels {
  title: string;
  claimant: string;
  employer: string;
  period: string;
  reference: string;
  generatedOn: string;
  date: string;
  description: string;
  category: string;
  place: string;
  amount: string;
  bill: string;
  yes: string;
  no: string;
  total: string;
  time: string;
  noBill: string;
  noPlace: string;
  billPages: string;
  employeeSignature: string;
  approvedBy: string;
  date2: string;
  generatedWith: string;
  photoCount: (n: number) => string;
}

export interface ClaimHtmlOptions {
  locale: string;
  dir: 'ltr' | 'rtl';
  includePhotos: boolean;
  /** Which layout; Classic when absent. Same data in every one. */
  template?: ClaimTemplateId;
  /** An inline image (data: or file uri) placed in the header; null for none. */
  logo?: string | null;
}

interface Ctx {
  claim: Claim;
  labels: ClaimLabels;
  opts: ClaimHtmlOptions;
  logo: string;
  rows: string;
  totals: string;
  period: string;
  title: string;
  meta: string;
  signatures: string;
  footer: string;
  billLines: readonly ClaimLine[];
  placeOf: (line: ClaimLine) => string;
  amountOf: (line: ClaimLine) => string;
  when: (line: ClaimLine) => string;
}

const esc = escapeHtml;

const BASE_CSS =
  '@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:-apple-system,Roboto,Arial,sans-serif;' +
  'font-size:10pt;color:#111;background:#fff;font-variant-numeric:tabular-nums;margin:0}h1{font-size:20pt;margin:0}' +
  'table{width:100%;border-collapse:collapse}th,td{padding:7px 5px;border-bottom:1px solid #ccc;text-align:start;vertical-align:top}' +
  'thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}.money{text-align:end;white-space:nowrap}' +
  '.total td{font-weight:600}.muted{color:#666}.label{color:#555}.logo{max-height:14mm;max-width:40mm;object-fit:contain}' +
  '.signatures{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:28px;break-inside:avoid}' +
  '.sign{padding-top:24px;border-bottom:1px solid #555}.sign-label{margin-top:5px}.sign-date{margin-top:14px;color:#555}' +
  'footer{margin-top:18px;color:#777;font-size:8pt}.bill-page{break-before:page;page-break-before:always}' +
  '.bill-page img{display:block;max-width:100%;max-height:200mm;object-fit:contain;margin:10px auto}';

function dateOnly(value: string, locale: string): string {
  return dateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00.000Z`),
  );
}

function build(claim: Claim, labels: ClaimLabels, opts: ClaimHtmlOptions): Ctx {
  const { locale } = opts;
  const placeOf = (line: ClaimLine): string => line.place?.trim() || '';
  const amountOf = (line: ClaimLine): string =>
    format(money(line.amount, line.currency), { locale });
  const when = (line: ClaimLine): string => {
    const date = dateOnly(line.date, locale);
    if (!line.capturedAt) return date;
    const at = new Date(line.capturedAt);
    if (Number.isNaN(at.getTime())) return date;
    const time = dateTimeFormat(locale, { timeStyle: 'short' }).format(at);
    // The entry's own day and the moment it was captured are different facts: only show the
    // time beside the day when they are the same day, else say when it was captured.
    const sameDay = dateTimeFormat('en-CA', { dateStyle: 'short' }).format(at) === line.date;
    return sameDay
      ? `${date} ${time}`
      : `${date} (${dateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(at)})`;
  };
  const rows = claim.lines
    .map(
      (line) =>
        `<tr><td>${esc(when(line))}</td><td>${esc(line.description)}</td><td>${esc(line.category)}</td>` +
        `<td>${placeOf(line) ? esc(placeOf(line)) : `<span class="muted">${esc(labels.noPlace)}</span>`}</td>` +
        `<td class="money">${esc(amountOf(line))}</td>` +
        `<td>${esc(line.photos.length ? labels.yes : labels.no)}</td></tr>`,
    )
    .join('');
  const totals = claim.totals
    .map(
      (total) =>
        `<tr class="total"><td colspan="4">${esc(labels.total)} · ${esc(total.currency)} (${total.count})</td>` +
        `<td class="money">${esc(format(money(total.total, total.currency), { locale }))}</td><td></td></tr>`,
    )
    .join('');
  const period = `${dateOnly(claim.header.periodStart, locale)} – ${dateOnly(claim.header.periodEnd, locale)}`;
  const h = claim.header;
  const meta =
    `<div class="meta"><div><span class="label">${esc(labels.claimant)}</span> ${esc(h.claimant)}</div>` +
    (h.employer === null
      ? ''
      : `<div><span class="label">${esc(labels.employer)}</span> ${esc(h.employer)}</div>`) +
    `<div><span class="label">${esc(labels.period)}</span> ${esc(period)}</div>` +
    `<div><span class="label">${esc(labels.reference)}</span> ${esc(h.reference)}</div>` +
    `<div><span class="label">${esc(labels.generatedOn)}</span> ${esc(dateOnly(h.generatedOn, locale))}</div></div>`;
  const signature = (label: string): string =>
    `<div><div class="sign"></div><div class="sign-label">${esc(label)}</div>` +
    `<div class="sign-date">${esc(labels.date2)}: __________________</div></div>`;
  return {
    claim,
    labels,
    opts,
    logo: opts.logo ? `<img class="logo" src="${esc(opts.logo)}" alt="">` : '',
    rows,
    totals,
    period,
    title: h.name ? `${labels.title} · ${h.name}` : labels.title,
    meta,
    signatures: `<div class="signatures">${signature(labels.employeeSignature)}${signature(labels.approvedBy)}</div>`,
    footer: `<footer>${esc(labels.generatedWith)}</footer>`,
    billLines: opts.includePhotos ? claim.lines.filter((line) => line.photos.length > 0) : [],
    placeOf,
    amountOf,
    when,
  };
}

function table(c: Ctx): string {
  const l = c.labels;
  return (
    `<table><thead><tr><th>${esc(l.date)} / ${esc(l.time)}</th><th>${esc(l.description)}</th>` +
    `<th>${esc(l.category)}</th><th>${esc(l.place)}</th><th>${esc(l.amount)}</th><th>${esc(l.bill)}</th></tr></thead>` +
    `<tbody>${c.rows}${c.totals}</tbody></table>`
  );
}

/** One page per bill: the caption, then each photo scaled to fit. */
function billPages(c: Ctx): string {
  return c.billLines
    .map(
      (line) =>
        `<section class="bill-page"><h2>${esc(line.description)}</h2><p>${esc(c.when(line))} · ` +
        `${esc(c.placeOf(line) || c.labels.noPlace)} · ${esc(c.amountOf(line))}</p>` +
        line.photos
          .map(
            (src) =>
              `<img src="${esc(src)}" alt="${esc(c.labels.photoCount(line.photos.length))}">`,
          )
          .join('') +
        `</section>`,
    )
    .join('');
}

/** Small thumbnails on the summary page itself: no separate bill pages. */
function billThumbs(c: Ctx): string {
  if (c.billLines.length === 0) return '';
  const cells = c.billLines
    .map((line) =>
      line.photos
        .map(
          (src) =>
            `<figure><img src="${esc(src)}" alt="${esc(c.labels.photoCount(line.photos.length))}">` +
            `<figcaption>${esc(line.description)} · ${esc(c.amountOf(line))}</figcaption></figure>`,
        )
        .join(''),
    )
    .join('');
  return `<h2>${esc(c.labels.billPages)}</h2><div class="thumbs">${cells}</div>`;
}

const TEMPLATES: Record<ClaimTemplateId, { css: string; render: (c: Ctx) => string }> = {
  classic: {
    css: '.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;margin:12px 0 18px}',
    render: (c) =>
      `<section><div class="top"><h1>${esc(c.title)}</h1>${c.logo}</div>${c.meta}${table(c)}` +
      `${c.signatures}${c.footer}</section>${billPages(c)}`,
  },
  compact: {
    css:
      '.top{display:flex;justify-content:space-between;align-items:center}h1{font-size:15pt}' +
      '.meta{display:flex;flex-wrap:wrap;gap:2px 18px;margin:6px 0 10px;font-size:9pt}th,td{padding:4px 5px;font-size:9pt}' +
      '.thumbs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}figure{margin:0;break-inside:avoid}' +
      'figure img{width:100%;height:38mm;object-fit:contain;border:1px solid #ccc}figcaption{font-size:7.5pt;color:#555;margin-top:2px}' +
      'h2{font-size:11pt;margin:14px 0 6px}.signatures{margin-top:16px}',
    render: (c) =>
      `<section><div class="top"><h1>${esc(c.title)}</h1>${c.logo}</div>${c.meta}${table(c)}` +
      `${billThumbs(c)}${c.signatures}${c.footer}</section>`,
  },
  modern: {
    css:
      '.band{background:#4f46e5;color:#fff;padding:14px 16px;border-radius:8px;display:flex;justify-content:space-between;align-items:center}' +
      '.band .label{color:#dcdcff}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;margin:14px 0 18px}' +
      'th{background:#eef0ff;color:#2f2a9e;border-bottom:2px solid #4f46e5}.total td{background:#f6f6ff}' +
      '.bill-page h2{color:#4f46e5}',
    render: (c) =>
      `<section><div class="band"><h1>${esc(c.title)}</h1>${c.logo}</div>${c.meta}${table(c)}` +
      `${c.signatures}${c.footer}</section>${billPages(c)}`,
  },
};

export function claimToHtml(claim: Claim, labels: ClaimLabels, opts: ClaimHtmlOptions): string {
  const template = TEMPLATES[opts.template ?? DEFAULT_CLAIM_TEMPLATE];
  const c = build(claim, labels, opts);
  return (
    `<!doctype html><html lang="${esc(opts.locale)}" dir="${opts.dir}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title>` +
    `<style>${BASE_CSS}${template.css}</style></head><body>${template.render(c)}</body></html>`
  );
}
