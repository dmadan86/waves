/**
 * export-data — ADR-012, portability as a feature rather than a threat.
 *
 * JSON is lossless: every version of every expense, every payer and share row,
 * settlements with their allocations, and the activity trail. CSV is the
 * spreadsheet view, and unlike the export people complain about elsewhere it
 * includes per-person settlement detail.
 *
 * Free, on the free tier, forever (ADR-011).
 */

import {
  errorResponse,
  HttpError,
  json,
  requireMembership,
  requireTwoStep,
  type AppClients,
  type AppSchema,
} from '../_shared/auth.ts';
import { ownGroupRows } from '../_shared/business.ts';
import type { enforceRateLimit } from '../_shared/rateLimit.ts';
import {
  familyName,
  familySubtotals,
  formatMinor,
  LEDGER_TABLE_COLUMNS,
  memberAmounts,
  PdfBuilder,
  splitMethodLabel,
  splitMemberName,
  wrapText,
} from '../_shared/core.js';

type GroupUnits = Parameters<typeof familyName>[0];

interface ExportRequest {
  /** Omit to export every group the caller belongs to. */
  groupId?: string;
  format?: 'json' | 'csv' | 'pdf';
  /** ';' for locales where ',' is the decimal separator (TDR §8). */
  csvSeparator?: string;
  /** Waves Business: the person's calendar day (YYYY-MM-DD), for the file name and the "Exported" line. */
  localDay?: string;
}

interface ExportDeps extends Pick<AppClients, 'asCaller' | 'asService'> {
  /** Whose data: personal Waves unless `business-export-data` says otherwise. */
  schema?: AppSchema;
  enforceRateLimit: typeof enforceRateLimit;
}

/** The day the file carries: the person's own, if it can be today somewhere; otherwise the server's (UTC). */
function exportDay(localDay: unknown): string {
  const now = Date.now();
  const near = [0, -1, 1].map((d) => new Date(now + d * 86_400_000).toISOString().slice(0, 10));
  return near.find((day) => day === localDay) ?? near[0]!;
}

export async function handleExportData(request: Request, deps: ExportDeps): Promise<Response> {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use POST');

    const body = (await request.json()) as ExportRequest;
    const format = body.format ?? 'json';
    const business = deps.schema === 'business';
    const today = exportDay(business ? body.localDay : undefined);
    const caller = deps.asCaller(request);
    const service = deps.asService();

    const { data: user, error: userError } = await caller.auth.getUser();
    if (userError || !user?.user) {
      throw new HttpError(401, 'NOT_AUTHENTICATED', 'Sign in first');
    }

    // The tightest bucket in the file. Called with no `groupId` this reads
    // every group somebody belongs to and builds a file out of it — worth
    // several seconds of database time, and worth doing ten times an hour at
    // the very most. ADR-012 says export must always be available; it does not
    // say it must be available in a loop.
    await deps.enforceRateLimit(service, request, 'export-data', user.user.id);

    let groupIds: string[];
    if (body.groupId) {
      await requireMembership(caller, body.groupId);
      groupIds = [body.groupId];
    } else {
      // RLS decides what "my groups" means; no manual filtering needed.
      const { data: groups, error } = await caller.from('groups').select('id');
      if (error) {
        console.error(JSON.stringify({ fn: 'export-data', detail: error.message }));
        throw new HttpError(500, 'INTERNAL', 'Could not complete request');
      }
      groupIds = (groups ?? []).map((group) => group.id);
    }

    if (groupIds.length === 0) {
      throw new HttpError(404, 'NOTHING_TO_EXPORT', 'You are not in any groups yet');
    }

    // The caller's own profile row — the account data they gave us, including the
    // optional postal address (ADR-012 portability, and the privacy screen's
    // promise that everything stored is exportable). The owner-only RPC also
    // includes private columns that cannot be selected from profiles directly.
    const { data: me, error: meError } = await caller
      .rpc('waves_my_profile')
      .select(
        'id, display_name, country_code, address, default_currency, default_vpa, payment_rail, payment_handle, locale, created_at',
      )
      .eq('id', user.user.id)
      .single();
    if (meError) {
      console.error(JSON.stringify({ fn: 'export-data', detail: meError.message }));
      throw new HttpError(500, 'EXPORT_INCOMPLETE', 'Could not complete request');
    }

    const exported = [];
    for (const groupId of groupIds) {
      // Some reads below use the service role; two-step is checked before any of them.
      await requireTwoStep(caller, groupId);
      // Keep company membership/profile reads under caller RLS, including in
      // account-wide exports. Company entries are always read as the caller.
      const { data: scope, error: scopeError } = await caller
        .from('groups')
        .select('type')
        .eq('id', groupId)
        .single();
      if (scopeError) throw new HttpError(500, 'EXPORT_INCOMPLETE', 'Could not complete request');
      // Waves Business has no shared expenses or settlements to read.
      const ledger = !business;
      const nothing = Promise.resolve({ data: [], error: null });
      const memberReader = scope?.type === 'company' ? caller : service;
      const [
        group,
        members,
        expenses,
        settlements,
        activity,
        companyEntries,
        vendors,
        vendorEntries,
        calendar,
      ] = await Promise.all([
        caller.from(ownGroupRows(deps.schema)).select('*').eq('id', groupId).single(),
        memberReader
          .from('group_members')
          // Hint the FK column: ghost_merges bridges group_members and profiles,
          // so an unqualified profiles embed is ambiguous.
          .select('*, profile:profiles!profile_id ( display_name )')
          .eq('group_id', groupId),
        !ledger
          ? nothing
          : service
              .from('expenses')
              // The FK is named explicitly because `expenses` and `expense_versions`
              // reference each other (expense_id, current_version_id) and PostgREST
              // refuses to guess which one an embed means.
              .select(
                `*, versions:expense_versions!expense_versions_expense_id_fkey (
               *, payers:expense_payers ( member_id, amount ),
                  shares:expense_shares ( member_id, amount ))`,
              )
              .eq('group_id', groupId),
        !ledger
          ? nothing
          : service
              .from('settlements')
              .select('*, allocations:settlement_allocations ( expense_id, amount )')
              .eq('group_id', groupId),
        scope?.type === 'company'
          ? Promise.resolve({ data: [], error: null })
          : service.from('activity_log').select('*').eq('group_id', groupId),
        scope?.type === 'company'
          ? caller
              .from('company_entries')
              // The site, and for wages the two amounts its cost is made of: what a site's total needs.
              .select(
                `id,group_id,member_id,paid_by_company,entry_kind,category,amount,currency,calc_mode,days,rate_minor,occurred_on,direction,status,note,review_note,reviewed_by,reviewed_at,version,created_at,updated_at,deleted_at,void_reason,vendor,gstin,invoice_no,gst_rate_bps,gst_amount_minor,distance_km,distance_unit,from_text,to_text,reimbursement_id,reimbursement_details${business ? ',project_id,gross_minor,claims_minor' : ''}`,
              )
              .eq('group_id', groupId)
          : Promise.resolve({ data: [], error: null }),
        // Vendor ledger: read as the caller, so an owner gets all, a manager their own vendors, a vendor itself.
        scope?.type === 'company'
          ? caller.from('company_vendors').select('id,name').eq('group_id', groupId)
          : Promise.resolve({ data: [], error: null }),
        scope?.type === 'company'
          ? caller
              .from('company_vendor_entries')
              .select(
                `id,vendor_id,kind,amount,occurred_on,note,status,review_note,funding_manager_id,received_at,version,deleted_at${business ? ',method,project_id' : ''}`,
              )
              .eq('group_id', groupId)
          : Promise.resolve({ data: [], error: null }),
        // Calendar (holidays, leave, events, dates): read as the caller, so each role exports only what it can see.
        scope?.type === 'company'
          ? Promise.all(
              ['company_holidays', 'company_leave', 'company_events', 'company_member_dates'].map(
                (table) => caller.from(table).select('*').eq('group_id', groupId),
              ),
            ).then((rs) => ({
              data: rs.map((r) => (r.data ?? []).filter((row) => !row.deleted_at)),
              error: rs.find((r) => r.error)?.error ?? null,
            }))
          : Promise.resolve({ data: [[], [], [], []], error: null }),
      ]);

      // An export that quietly omits half the ledger is worse than no export at
      // all — this is the feature people leave a competitor *for* (ADR-012).
      for (const [label, result] of Object.entries({
        group,
        members,
        expenses,
        settlements,
        activity,
        companyEntries,
        vendors,
        vendorEntries,
        calendar,
      })) {
        if (result.error) {
          console.error(JSON.stringify({ fn: 'export-data', label, detail: result.error.message }));
          throw new HttpError(500, 'EXPORT_INCOMPLETE', 'Could not complete request');
        }
      }

      exported.push({
        group: group.data,
        members: members.data ?? [],
        expenses: expenses.data ?? [],
        settlements: settlements.data ?? [],
        activity: activity.data ?? [],
        companyEntries: companyEntries.data ?? [],
        companyVendors: vendors.data ?? [],
        companyVendorEntries: vendorEntries.data ?? [],
        companyHolidays: calendar.data[0] ?? [],
        companyLeave: calendar.data[1] ?? [],
        companyEvents: calendar.data[2] ?? [],
        companyMemberDates: calendar.data[3] ?? [],
      });
    }

    if (format === 'json') {
      return json({
        filename: `waves-export-${today}.json`,
        contentType: 'application/json',
        content: JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            schemaVersion: 1,
            // Amounts stay in minor units, as strings: re-importing this file
            // must reproduce the ledger exactly (ADR-003).
            amountUnit: 'minor',
            profile: me,
            groups: exported,
          },
          null,
          2,
        ),
      });
    }

    if (format === 'pdf') {
      const pdf = new PdfBuilder();
      pdf.heading('Waves - ledger export', 17);
      pdf.body(`Exported ${today}`, 9);

      for (const entry of exported) {
        const group = entry.group as Record<string, unknown> | null;
        const nameOf = (memberId: string | null): string => {
          const member = entry.members.find(
            (row: Record<string, unknown>) => row.id === memberId,
          ) as Record<string, unknown> | undefined;
          const profile = member?.profile as { display_name?: string } | undefined;
          return profile?.display_name ?? (member?.ghost_name as string) ?? 'unknown';
        };

        pdf.spacer(10);
        pdf.heading((group?.name as string) ?? 'Group', 14);
        const range =
          group?.start_date && group?.end_date ? `${group.start_date} - ${group.end_date}` : null;
        const meta = [range, group?.type as string, group?.default_currency as string]
          .filter(Boolean)
          .join('  ·  ');
        if (meta) pdf.body(meta, 9);

        // Per-currency totals — active expenses only, never summed across
        // currencies (ADR-004).
        const totals = new Map<string, bigint>();
        const activeExpenses: {
          date: string;
          description: string;
          category: string;
          currency: string;
          amount: bigint;
          payers: string;
          paidDetail: string;
          splitDetail: string;
          payerRows: { member_id: string | null; amount: bigint | number | string }[];
          shareRows: { member_id: string | null; amount: bigint | number | string }[];
        }[] = [];
        const units = group?.units as GroupUnits | null | undefined;
        // A share's owner with their family beside the name; unchanged without families.
        const nameWithFamily = (memberId: string | null): string => {
          const family = familyName(units, memberId);
          return family ? `${nameOf(memberId)} (${family})` : nameOf(memberId);
        };

        for (const expense of entry.expenses) {
          if (expense.deleted_at) continue;
          const current = expense.versions?.find(
            (version: Record<string, unknown>) => version.id === expense.current_version_id,
          );
          if (!current) continue;
          const currency = String(current.currency).toUpperCase();
          const amount = BigInt(current.amount);
          totals.set(currency, (totals.get(currency) ?? 0n) + amount);
          const shareName = (id: string | null) =>
            splitMemberName(current.split_params, id, nameWithFamily(id));
          activeExpenses.push({
            date: String(current.expense_date ?? ''),
            description: String(current.description ?? ''),
            category: String(current.category ?? ''),
            currency,
            amount,
            payers: (current.payers ?? [])
              .map((payer: Record<string, unknown>) => nameOf(payer.member_id as string))
              .join(' + '),
            paidDetail: memberAmounts(current.payers, currency, nameWithFamily),
            splitDetail: `${splitMethodLabel(current.split_type)}: ${memberAmounts(current.shares, currency, shareName)}`,
            payerRows: current.payers ?? [],
            shareRows: current.shares ?? [],
          });
        }

        pdf.subheading('Totals', 11);
        if (totals.size === 0) {
          pdf.body('No expenses yet.', 10);
        } else {
          for (const [currency, total] of [...totals].sort((a, b) => a[0].localeCompare(b[0]))) {
            pdf.body(`${formatMinor(total, currency)} ${currency}`, 11);
          }
        }

        if (activeExpenses.length > 0) {
          // Column widths come from @waves/core, where a test proves the row
          // clears the printable page width so the last column is never cut off.
          const [dateW, descW, catW, amountW, paidW] = LEDGER_TABLE_COLUMNS.map((c) => c.width);
          pdf.subheading('Expenses', 11);
          pdf.columns(
            [
              { text: 'Date', width: dateW },
              { text: 'Description', width: descW },
              { text: 'Category', width: catW },
              { text: 'Amount', width: amountW },
              { text: 'Paid by', width: paidW },
            ],
            9,
          );
          activeExpenses.sort((a, b) => a.date.localeCompare(b.date));
          for (const row of activeExpenses) {
            pdf.columns(
              [
                { text: row.date, width: dateW },
                { text: row.description, width: descW },
                { text: row.category, width: catW },
                {
                  text: `${formatMinor(row.amount, row.currency)} ${row.currency}`,
                  width: amountW,
                },
                { text: row.payers, width: paidW },
              ],
              9,
            );
            // Small lines under the row; long lists wrap instead of being clipped.
            for (const line of wrapText(`Paid by: ${row.paidDetail}`, 120)) pdf.body(line, 7);
            for (const line of wrapText(`Split - ${row.splitDetail}`, 120)) pdf.body(line, 7);
          }
        }

        if (entry.companyEntries.length > 0) {
          pdf.subheading('Business entries', 11);
          const companyTotals = new Map<string, bigint>();
          for (const row of entry.companyEntries) {
            const key = row.category ?? '';
            const label = companyExportTagLabel(key, group?.company_tags);
            pdf.body(
              `${row.occurred_on}  ${row.paid_by_company ? 'Paid by: Business' : nameOf(row.member_id)}  ${row.entry_kind}  ` +
                `${label}${label !== key ? ` (${key})` : ''}  ` +
                `${formatMinor(row.amount, row.currency)} ${row.currency}  (${row.deleted_at ? 'voided' : row.status})`,
              9,
            );
            if (
              !row.deleted_at &&
              row.entry_kind === 'expense' &&
              ['approved', 'reimbursed'].includes(row.status)
            ) {
              companyTotals.set(
                row.currency,
                (companyTotals.get(row.currency) ?? 0n) + BigInt(row.amount),
              );
            }
          }
          for (const [currency, amount] of companyTotals) {
            pdf.body(`Expense total: ${formatMinor(amount, currency)} ${currency}`, 10);
          }
        }

        if (entry.companyVendorEntries.length > 0) {
          pdf.subheading('Vendor ledger', 11);
          for (const row of entry.companyVendorEntries) {
            pdf.body(
              `${row.occurred_on}  Vendor: ${vendorName(entry, row.vendor_id)}  ${row.kind}  ` +
                `${formatMinor(row.amount, entry.group?.default_currency ?? 'INR')} ${entry.group?.default_currency ?? 'INR'}  ${row.method ? `${row.method}  ` : ''}(${row.deleted_at ? 'voided' : row.status})`,
              9,
            );
          }
        }

        // Per-family block (only when the group has families): paid, share, net.
        const subtotals = familySubtotals(
          units,
          activeExpenses.map((row) => ({
            currency: row.currency,
            payers: row.payerRows,
            shares: row.shareRows,
          })),
        );
        if (subtotals.length > 0) {
          pdf.subheading('Families', 11);
          for (const row of subtotals) {
            pdf.body(
              `${row.family}: paid ${formatMinor(row.paid, row.currency)}, share ` +
                `${formatMinor(row.share, row.currency)}, net ${formatMinor(row.net, row.currency)} ` +
                row.currency,
              9,
            );
          }
        }

        // Settlements — the per-person detail, matching the CSV's fidelity.
        if (entry.settlements.length > 0) {
          pdf.subheading('Settlements', 11);
          for (const settlement of entry.settlements) {
            pdf.body(
              `${settlement.initiated_at?.slice(0, 10) ?? ''}  ` +
                `${nameOf(settlement.from_member_id)} -> ${nameOf(settlement.to_member_id)}  ` +
                `${formatMinor(settlement.amount, settlement.currency)} ` +
                `${String(settlement.currency).toUpperCase()}  (${settlement.status})`,
              9,
            );
          }
        }
      }

      return json({
        filename: `waves-export-${today}.pdf`,
        contentType: 'application/pdf',
        encoding: 'base64',
        content: btoa(pdf.build()),
      });
    }

    const separator = body.csvSeparator ?? ',';
    const escape = (value: unknown): string => {
      let text = value === null || value === undefined ? '' : String(value);
      // Formula injection: a cell an app opens as a spreadsheet treats a leading
      // =, +, -, @ (or tab/CR) as a formula, so `=HYPERLINK(...)` in an expense
      // description would run on open. Descriptions and names are user-typed and
      // land here verbatim. Neutralise by prefixing a single quote, then quote
      // as usual.
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return /["\n]|,|;/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };

    // The Family column exists only when some exported group has families, so a
    // file without any is byte-for-byte what it was.
    const anyFamilies = exported.some(
      (entry) => Object.keys((entry.group?.units as object | null) ?? {}).length > 0,
    );
    const rows: string[][] = [
      [
        'group',
        'type',
        'date',
        'description',
        'currency',
        'amount_minor',
        'paid_by',
        'owed_by',
        'owed_amount_minor',
        'status',
        'version',
        'Paid by',
        'Split method',
        'Split between',
        'company_category',
        'company_direction',
        'review_note',
        'vendor',
        'gstin',
        'invoice_no',
        'gst_rate_bps',
        'gst_amount_minor',
        'distance_km',
        'distance_unit',
        'from_text',
        'to_text',
        'reimbursement_id',
        'reimbursement_details',
        'calc_mode',
        'days',
        'rate_minor',
        'company_category_label',
        'project_id',
        'gross_minor',
        'claims_minor',
        'recovery_minor',
        'funding_manager',
        'Employee ID',
        'Department',
        'Employment type',
        ...(anyFamilies ? ['Family'] : []),
        // How a vendor was paid. Always the last column.
        ...(business ? ['payment_method'] : []),
      ],
    ];

    for (const entry of exported) {
      const nameOf = (memberId: string | null): string => {
        const member = entry.members.find((row: Record<string, unknown>) => row.id === memberId);
        return (
          (member?.profile?.display_name as string) ?? (member?.ghost_name as string) ?? 'unknown'
        );
      };

      const units = entry.group?.units as GroupUnits | null | undefined;
      const family = (cells: string[], memberId: string | null): string[] =>
        anyFamilies
          ? [
              ...cells,
              ...Array(Math.max(0, 40 - cells.length)).fill(''),
              familyName(units, memberId),
            ]
          : cells;
      const live: Parameters<typeof familySubtotals>[1] = [];
      for (const row of entry.companyEntries) {
        rows.push(
          family(
            [
              entry.group?.name ?? '',
              `company_${row.entry_kind}`,
              row.occurred_on,
              row.note ?? '',
              row.currency,
              String(row.amount),
              row.paid_by_company ? 'Business' : '',
              row.paid_by_company ? '' : nameOf(row.member_id),
              '',
              row.deleted_at ? 'voided' : row.status,
              `v${row.version}`,
              '',
              '',
              '',
              row.category ?? '',
              row.direction ?? '',
              row.review_note ?? '',
              String(row.vendor ?? ''),
              String(row.gstin ?? ''),
              String(row.invoice_no ?? ''),
              String(row.gst_rate_bps ?? ''),
              String(row.gst_amount_minor ?? ''),
              String(row.distance_km ?? ''),
              String(row.distance_unit ?? 'km'),
              String(row.from_text ?? ''),
              String(row.to_text ?? ''),
              String(row.reimbursement_id ?? ''),
              JSON.stringify(row.reimbursement_details ?? null),
              String(row.calc_mode ?? ''),
              String(row.days ?? ''),
              String(row.rate_minor ?? ''),
              companyExportTagLabel(row.category ?? '', entry.group?.company_tags),
              String(row.project_id ?? ''),
              String(row.gross_minor ?? ''),
              String(row.claims_minor ?? ''),
              String(row.recovery_minor ?? ''),
              row.funding_manager_id ? nameOf(row.funding_manager_id as string) : '',
              row.paid_by_company
                ? ''
                : String(
                    entry.members.find((m: Record<string, unknown>) => m.id === row.member_id)
                      ?.employee_id ?? '',
                  ),
              row.paid_by_company
                ? ''
                : companyExportDepartment(entry.group, entry.members, row.member_id),
              row.paid_by_company
                ? ''
                : String(
                    entry.members.find((m: Record<string, unknown>) => m.id === row.member_id)
                      ?.employment_type ?? '',
                  ),
            ],
            row.member_id,
          ),
        );
      }

      for (const row of entry.companyVendorEntries) {
        const cells = Array(36).fill('');
        const vals: Record<number, string> = {
          0: entry.group?.name ?? '',
          1: `company_vendor_${row.kind}`,
          2: row.occurred_on,
          3: row.note ?? '',
          4: String(entry.group?.default_currency ?? 'INR'),
          5: String(row.amount),
          9: row.deleted_at ? 'voided' : row.status,
          10: `v${row.version}`,
          16: row.review_note ?? '',
          17: vendorName(entry, row.vendor_id),
          [business ? rows[0]!.indexOf('funding_manager') : 35]: row.funding_manager_id
            ? nameOf(row.funding_manager_id as string)
            : '',
        };
        for (const [i, v] of Object.entries(vals)) cells[Number(i)] = v;
        if (business) cells[rows[0]!.indexOf('project_id')] = String(row.project_id ?? '');
        const line = family(cells, null);
        if (business) {
          line.push(...Array(rows[0]!.length - 1 - line.length).fill(''), String(row.method ?? ''));
        }
        rows.push(line);
      }

      for (const expense of entry.expenses) {
        const current = expense.versions?.find(
          (version: Record<string, unknown>) => version.id === expense.current_version_id,
        );
        if (!current) continue;
        if (!expense.deleted_at) {
          live.push({
            currency: String(current.currency).toUpperCase(),
            payers: current.payers,
            shares: current.shares,
          });
        }
        const payers = (current.payers ?? [])
          .map((payer: Record<string, unknown>) => nameOf(payer.member_id as string))
          .join(' + ');

        const shareName = (id: string | null) =>
          splitMemberName(current.split_params, id, nameOf(id));
        for (const share of current.shares ?? []) {
          rows.push(
            family(
              [
                entry.group?.name ?? '',
                expense.deleted_at ? 'expense (deleted)' : 'expense',
                current.expense_date,
                current.description,
                current.currency,
                current.amount,
                payers,
                shareName(share.member_id),
                share.amount,
                expense.deleted_at ? 'deleted' : 'active',
                `v${current.version_no}`,
                memberAmounts(current.payers, current.currency, nameOf, '; '),
                splitMethodLabel(current.split_type),
                memberAmounts(current.shares, current.currency, shareName, '; '),
              ],
              share.member_id,
            ),
          );
        }
      }

      // Per-family subtotals, one row each: description is the family, amount_minor
      // what it paid, owed_amount_minor its share, status its net (paid - share).
      // The importer reads only 'expense' and 'settlement' rows, so these are inert there.
      for (const sub of familySubtotals(units, live)) {
        rows.push([
          entry.group?.name ?? '',
          'family subtotal',
          '',
          sub.family,
          sub.currency,
          String(sub.paid),
          '',
          sub.family,
          String(sub.share),
          String(sub.net),
          '',
          '',
          '',
          '',
          sub.family,
        ]);
      }

      // Per-person settlement detail — the part competitors leave out.
      for (const settlement of entry.settlements) {
        rows.push(
          family(
            [
              entry.group?.name ?? '',
              'settlement',
              settlement.initiated_at?.slice(0, 10) ?? '',
              settlement.note ?? `${settlement.method} payment`,
              settlement.currency,
              settlement.amount,
              nameOf(settlement.from_member_id),
              nameOf(settlement.to_member_id),
              settlement.amount,
              settlement.status,
              '',
              '',
              '',
              '',
            ],
            null,
          ),
        );
      }
    }

    return json({
      filename: `waves-export-${today}.csv`,
      contentType: 'text/csv',
      content: rows
        .map((row) =>
          [...row, ...Array(Math.max(0, rows[0].length - row.length)).fill('')]
            .map(escape)
            .join(separator),
        )
        .join('\n'),
    });
  } catch (error) {
    return errorResponse(error, { fn: 'export-data' });
  }
}

/** Keep unknown keys verbatim; shared labels are display metadata only. */
function vendorName(entry: { companyVendors: Record<string, unknown>[] }, id: unknown): string {
  return String(entry.companyVendors.find((v) => v.id === id)?.name ?? 'unknown');
}

export function companyExportDepartment(
  group: Record<string, unknown> | null | undefined,
  members: Record<string, unknown>[],
  memberId: unknown,
): string {
  const id = members.find((m) => m.id === memberId)?.department_id;
  const list = (group?.company_departments ?? []) as { id: string; name: string }[];
  return list.find((d) => d.id === id)?.name ?? '';
}

function companyExportTagLabel(key: string, tags: unknown): string {
  if (Array.isArray(tags)) {
    const tag = tags.find((value) => value && value.key === key && typeof value.label === 'string');
    if (tag) return tag.label;
  }
  return key;
}
