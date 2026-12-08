import { pdfFileName } from '@/lib/pdfFileName';

export interface PayslipLabels {
  title: string;
  employee: string;
  period: string;
  paidOn: string;
  days: string;
  wages: string;
  allowances: string;
  gross: string;
  advanceCut: string;
  deductions: string;
  net: string;
  paidNow: string;
  stillDue: string;
  footer: string;
}
export interface PayslipData {
  companyName: string;
  logoUrl?: string | null;
  employeeName: string;
  employeeId?: string | null;
  periodStart: string;
  periodEnd: string;
  paidOn: string;
  days?: string | null;
  wages: bigint;
  allowances: bigint;
  gross: bigint;
  advanceCut: bigint;
  deductions: bigint;
  net: bigint;
  /** Cash paid now, when it differs from net (a part payment, or earlier dues paid with it). */
  paidNow?: bigint;
  /** Wages still owed after a part payment. */
  stillDue?: bigint;
}
export interface PayslipFormat {
  money: (minor: bigint) => string;
  date: (iso: string) => string;
  /** The active locale, so Arabic reads right to left. */
  lang?: string;
  rtl?: boolean;
}

const escape = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function renderPayslipHtml(
  data: PayslipData,
  labels: PayslipLabels,
  fmt: PayslipFormat,
): string {
  let logo = '';
  try {
    const url = new URL(data.logoUrl ?? '');
    if (
      ['https:', 'http:'].includes(url.protocol) &&
      url.hostname &&
      !url.username &&
      !url.password
    )
      logo = `<img alt="" src="${escape(url.href)}">`;
  } catch {
    /* No usable remote logo. */
  }
  const row = (label: string, amount: bigint, always = false) =>
    amount !== 0n || always
      ? `<tr><td>${escape(label)}</td><td class="num">${escape(fmt.money(amount))}</td></tr>`
      : '';
  const person = data.employeeId ? `${data.employeeName} · ${data.employeeId}` : data.employeeName;
  return `<!doctype html><html lang="${escape(fmt.lang ?? 'en')}" dir="${fmt.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>
  @page{size:A4;margin:20mm}body{font:13px Arial,sans-serif;color:#242238}header{display:flex;align-items:center;gap:16px}img{width:64px;height:64px;object-fit:contain}h1{font-size:24px}h2{font-size:16px}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:10px;border-bottom:1px solid #ddd;overflow-wrap:anywhere}.num{text-align:end;white-space:nowrap}.summary{margin-inline-start:auto;width:65%}footer{font-size:10px;color:#777;margin-top:36px}
  </style></head><body><header>${logo}<h1>${escape(data.companyName)}</h1></header>
  <h2>${escape(labels.title)}</h2><p>${escape(labels.employee)}: ${escape(person)}<br>${escape(labels.period)}: ${escape(fmt.date(data.periodStart))} – ${escape(fmt.date(data.periodEnd))}<br>${escape(labels.paidOn)}: ${escape(fmt.date(data.paidOn))}</p>
  <table class="summary"><tbody>${data.days ? `<tr><td>${escape(labels.days)}</td><td class="num">${escape(data.days)}</td></tr>` : ''}${row(labels.wages, data.wages)}${row(labels.allowances, data.allowances)}${row(labels.gross, data.gross, true)}${row(labels.advanceCut, data.advanceCut)}${row(labels.deductions, data.deductions)}${row(labels.net, data.net, true)}${data.paidNow !== undefined && data.paidNow !== data.net ? row(labels.paidNow, data.paidNow, true) : ''}${row(labels.stillDue, data.stillDue ?? 0n)}</tbody></table>
  <footer>${escape(labels.footer)}</footer></body></html>`;
}

/** The shared payslip's file name: title, person and the period's first day. */
export function payslipFileName(title: string, employeeName: string, periodStart: string): string {
  return pdfFileName(`${title} ${employeeName} ${periodStart}`);
}

export async function sharePayslipPdf(
  data: PayslipData,
  labels: PayslipLabels,
  fmt: PayslipFormat,
): Promise<boolean> {
  const [{ printAvailable, printHtmlToFile }, FileSystem, Sharing] = await Promise.all([
    import('@/lib/print'),
    import('expo-file-system'),
    import('expo-sharing'),
  ]);
  if (!printAvailable()) return false;
  const printed = await printHtmlToFile(renderPayslipHtml(data, labels, fmt));
  if (!printed) return false;
  // The printer names its file with a random id, which is what the employee would
  // receive. Name it for the person and period instead ("Payslip A Staff 2026-12-01.pdf").
  let file = new FileSystem.File(printed);
  try {
    const named = new FileSystem.File(
      FileSystem.Paths.cache,
      payslipFileName(labels.title, data.employeeName, data.periodStart),
    );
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
      dialogTitle: labels.title,
    });
    return true;
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      /* Best-effort cleanup. */
    }
  }
}
