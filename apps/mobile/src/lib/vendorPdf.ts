import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  orderLabel,
  orderLineTotal,
  orderTotal,
  receiptLabel,
  receiptStatus,
  type VendorOrder,
  type VendorReceipt,
  type VendorStatementRow,
} from '@waves/core';

import { pdfFileName } from '@/lib/pdfFileName';
import { printAvailable, printHtmlToFile } from '@/lib/print';

const esc = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

// Mirrors the LinkedIn blue theme brand token; PDF HTML has no theme context.
const BRAND = '#0A66C2';
const CSS = `body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1c1b2e;padding:32px}
.brand{color:${BRAND};font-weight:800;font-size:20px}h1{font-size:22px;margin:4px 0 16px}
table{width:100%;border-collapse:collapse}td,th{padding:8px 4px;border-bottom:1px solid #e6e4f2;text-align:left;font-size:14px}
.num{text-align:right;font-variant-numeric:tabular-nums}.k{color:#6b6880;width:38%}
.big{font-size:26px;font-weight:800;color:${BRAND}}.foot{margin-top:28px;color:#6b6880;font-size:12px}`;

export interface PdfFormat {
  money: (minor: bigint) => string;
  date: (iso: string) => string;
}

export interface ReceiptLabels {
  receiptTitle: string;
  companyLabel: string;
  vendorLabel: string;
  dateLabel: string;
  amountLabel: string;
  method: string;
  reference: string;
  balanceAfter: string;
  advance: string;
  statusLabel: string;
  recorded: string;
  received: string;
  waitingSync: string;
  notReceived: string;
  vendorSays: string;
  receiptFooter: string;
  methods: Record<string, string>;
}

export function renderReceiptHtml(
  r: VendorReceipt,
  company: string,
  l: ReceiptLabels,
  f: PdfFormat,
): string {
  const row = (k: string, v: string) => `<tr><td class="k">${esc(k)}</td><td>${esc(v)}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="brand">Waves</div><h1>${esc(l.receiptTitle)} ${esc(receiptLabel(r.receiptNo))}</h1>
<div class="big">${esc(f.money(r.amount))}</div><table>
${row(l.companyLabel, company)}${row(l.vendorLabel, r.vendorName)}${row(l.dateLabel, f.date(r.date))}
${r.method ? row(l.method, l.methods[r.method] ?? r.method) : ''}${r.reference ? row(l.reference, r.reference) : ''}
${row(l.balanceAfter, r.balanceAfter < 0n ? `${f.money(-r.balanceAfter)} ${l.advance}` : f.money(r.balanceAfter))}
${row(l.statusLabel, { pending: l.waitingSync, disputed: l.notReceived, received: l.received, recorded: l.recorded }[receiptStatus(r)])}
${r.disputed && r.disputeNote ? row(l.vendorSays, r.disputeNote) : ''}</table>
<div class="foot">${esc(l.receiptFooter)}</div></body></html>`;
}

export interface StatementLabels {
  statementTitle: string;
  dateLabel: string;
  amountLabel: string;
  balance: string;
  kinds: Record<string, string>;
}

export function renderStatementHtml(
  vendorName: string,
  company: string,
  rows: readonly VendorStatementRow[],
  balance: bigint,
  l: StatementLabels,
  f: PdfFormat,
): string {
  const body = rows
    .map(
      (r) =>
        `<tr><td>${esc(f.date(r.date))}</td><td>${esc(l.kinds[r.kind] ?? r.kind)}${
          r.receiptNo ? ` ${esc(receiptLabel(r.receiptNo))}` : ''
        }${r.note ? ` · ${esc(r.note)}` : ''}</td><td class="num">${esc(
          `${r.signed < 0n ? '−' : ''}${f.money(r.signed < 0n ? -r.signed : r.signed)}`,
        )}</td><td class="num">${esc(f.money(r.balance))}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="brand">Waves</div><h1>${esc(l.statementTitle)}</h1><p>${esc(company)} · ${esc(vendorName)}</p>
<table><tr><th>${esc(l.dateLabel)}</th><th></th><th class="num">${esc(l.amountLabel)}</th><th class="num">${esc(l.balance)}</th></tr>${body}</table>
<p class="big">${esc(l.balance)}: ${esc(f.money(balance))}</p></body></html>`;
}

export interface OrderLabels {
  purchaseOrder: string;
  companyLabel: string;
  vendorLabel: string;
  itemName: string;
  itemQty: string;
  amountLabel: string;
  /** "Expected {date}" */
  expectedOn: string;
  total: string;
  units: Record<string, string>;
}

export function renderOrderHtml(
  o: VendorOrder,
  vendorName: string,
  company: string,
  l: OrderLabels,
  f: PdfFormat,
): string {
  const rows = o.items
    .map(
      (i) =>
        `<tr><td>${esc(i.name)}</td><td>${esc(i.qty.includes('.') ? i.qty.replace(/\.?0+$/, '') : i.qty)} ${esc(
          l.units[i.unit] ?? i.unit,
        )}</td><td class="num">${esc(f.money(i.unitPrice))}</td><td class="num">${esc(
          f.money(orderLineTotal(i.qty, i.unitPrice)),
        )}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="brand">Waves</div><h1>${esc(l.purchaseOrder)} ${esc(orderLabel(o.orderNo))}</h1>
<p>${esc(l.companyLabel)}: ${esc(company)}<br>${esc(l.vendorLabel)}: ${esc(vendorName)}${
    o.expectedOn ? `<br>${esc(l.expectedOn.replace('{date}', f.date(o.expectedOn)))}` : ''
  }</p>
<table><tr><th>${esc(l.itemName)}</th><th>${esc(l.itemQty)}</th><th class="num"></th><th class="num">${esc(l.amountLabel)}</th></tr>${rows}</table>
<p class="big">${esc(l.total)}: ${esc(f.money(orderTotal(o.items)))}</p>${o.note ? `<p>${esc(o.note)}</p>` : ''}</body></html>`;
}

/** Render and open the share sheet. False when printing/sharing is unavailable. */
export async function shareHtmlAsPdf(html: string, title: string): Promise<boolean> {
  if (!printAvailable()) return false;
  const printed = await printHtmlToFile(html);
  if (!printed) return false;
  // The printer names its file with a random id; the share sheet and the saved file
  // would read "3347672e-….pdf". Give it the document's own title instead.
  let file = new FileSystem.File(printed);
  try {
    const named = new FileSystem.File(FileSystem.Paths.cache, pdfFileName(title));
    if (named.exists) named.delete();
    file.move(named);
    file = named;
  } catch {
    // Keep the printer's name rather than fail the share.
  }
  const uri = file.uri;
  try {
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: title,
    });
    return true;
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      /* Best-effort privacy cleanup. */
    }
  }
}
