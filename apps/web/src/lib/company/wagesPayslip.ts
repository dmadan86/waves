/** The payslip as printable HTML: the phone's lib/payslipPdf.ts rules (Net always; Paid now only when it differs from Net; Still due only above zero). */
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
  paidNow?: bigint;
  stillDue?: bigint;
}
export interface PayslipFormat {
  money: (minor: bigint) => string;
  date: (iso: string) => string;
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
  return `<!doctype html><html lang="${escape(fmt.lang ?? 'en')}" dir="${fmt.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escape(labels.title)}</title><style>
  @page{size:A4;margin:20mm}body{font:13px Arial,sans-serif;color:#242238}header{display:flex;align-items:center;gap:16px}img{width:64px;height:64px;object-fit:contain}h1{font-size:24px}h2{font-size:16px}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:10px;border-bottom:1px solid #ddd;overflow-wrap:anywhere}.num{text-align:end;white-space:nowrap}.summary{margin-inline-start:auto;width:65%}footer{font-size:10px;color:#555;margin-top:36px}
  </style></head><body><header>${logo}<h1>${escape(data.companyName)}</h1></header>
  <h2>${escape(labels.title)}</h2><p>${escape(labels.employee)}: ${escape(person)}<br>${escape(labels.period)}: ${escape(fmt.date(data.periodStart))} – ${escape(fmt.date(data.periodEnd))}<br>${escape(labels.paidOn)}: ${escape(fmt.date(data.paidOn))}</p>
  <table class="summary"><tbody>${data.days ? `<tr><td>${escape(labels.days)}</td><td class="num">${escape(data.days)}</td></tr>` : ''}${row(labels.wages, data.wages)}${row(labels.allowances, data.allowances)}${row(labels.gross, data.gross, true)}${row(labels.advanceCut, data.advanceCut)}${row(labels.deductions, data.deductions)}${row(labels.net, data.net, true)}${data.paidNow !== undefined && data.paidNow !== data.net ? row(labels.paidNow, data.paidNow, true) : ''}${row(labels.stillDue, data.stillDue ?? 0n)}</tbody></table>
  <footer>${escape(labels.footer)}</footer></body></html>`;
}

export interface SlipKey {
  readonly id: string;
  readonly memberId: string;
  readonly start: string;
  readonly end: string;
}

/** A slip only for a payment made in this session, in the period on screen, and already synced. */
export function syncedSlip<S extends SlipKey>(
  slips: ReadonlyMap<string, S>,
  memberId: string,
  range: { start: string; end: string },
  entries: readonly { id: string; pending?: boolean; deleted?: boolean }[],
): S | undefined {
  for (const slip of slips.values()) {
    if (slip.memberId !== memberId || slip.end < range.start || slip.start > range.end) continue;
    const entry = entries.find((e) => e.id === slip.id);
    if (entry && !entry.pending && !entry.deleted) return slip;
  }
  return undefined;
}
