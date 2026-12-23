'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { isSettled, type SettlementStatus } from '@waves/core';
import { computeLedger } from '@waves/api-client';
import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { useStrings } from '@/i18n-context';
import { waves } from '@/lib/waves';
import { saveBytes } from '@/lib/download';
import {
  buildGroupExportRows,
  csvCell,
  renderExportHtml,
  safeRows,
  type ExportInclude,
} from '@/lib/groupExport';
import { friendlyError } from '@/lib/errors';

export default function ExportPage() {
  return <AppFrame current={Section.Groups}>{() => <ExportGroup />}</AppFrame>;
}

/**
 * Print a statement through a hidden frame: "Save as PDF" in the browser's dialog.
 * Resolves once the dialog has been handed over (Chromium returns when it closes),
 * rejects if the frame never loads or the browser refuses to print.
 */
function printStatement(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0';
    frame.setAttribute('aria-hidden', 'true');
    const cleanup = () => setTimeout(() => frame.remove(), 60_000);
    const stall = setTimeout(() => {
      frame.remove();
      reject(new Error('print frame did not load'));
    }, 15_000);
    frame.onload = () => {
      clearTimeout(stall);
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        resolve();
      } catch (caught) {
        frame.remove();
        reject(caught);
        return;
      }
      cleanup();
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

function ExportGroup() {
  const { t, language } = useStrings();
  const { groupId } = useParams<{ groupId: string }>();
  const [include, setInclude] = useState<ExportInclude>({
    expenses: true,
    balances: true,
    settlements: true,
  });
  const [busy, setBusy] = useState(false);
  const [preparingPdf, setPreparingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const none = !include.expenses && !include.balances && !include.settlements;
  const toggle = (key: keyof ExportInclude) =>
    setInclude((value) => ({ ...value, [key]: !value[key] }));

  const buildRows = async () => {
    const [group, members, expenses, settlements] = await Promise.all([
      waves.groupRow(groupId),
      waves.allMembers(groupId),
      waves.expenses(groupId),
      waves.settlements(groupId),
    ]);
    const names = new Map(
      members.map((member) => [
        member.id,
        member.profile?.display_name ?? member.ghost_name ?? t.groupsIo.someone,
      ]),
    );
    const active = expenses.flatMap((expense) =>
      expense.deleted_at || !expense.currentVersion ? [] : [expense.currentVersion],
    );
    // The same ledger the group page draws: converts at saved rates when the
    // group settles in its own currency, and counts auto-confirmed payments.
    const ledger = computeLedger(
      expenses,
      settlements,
      group?.default_currency ?? 'INR',
      group?.convert_to_group_currency === true,
    );
    const balances = [...ledger.net].flatMap(([currency, byMember]) =>
      [...byMember].map(([member, amount]) => ({
        currency,
        amount,
        member: names.get(member) ?? t.groupsIo.someone,
      })),
    );
    const settled = settlements.filter((row) => isSettled(row.status as SettlementStatus));
    const rows = buildGroupExportRows({
      include,
      expenses: active.map((row) => ({
        date: row.expense_date,
        description: row.description || t.groupsIo.untitled,
        currency: row.currency,
        amount: row.amount,
      })),
      settlements: settled.map((row) => ({
        date: row.confirmed_at ?? row.initiated_at,
        currency: row.currency,
        amount: row.amount,
        from: names.get(row.from_member_id) ?? t.groupsIo.someone,
        to: names.get(row.to_member_id) ?? t.groupsIo.someone,
      })),
      balances,
    });
    return { rows, title: group?.name?.trim() || t.groupsIo.group };
  };

  const download = async (format: 'csv' | 'json' | 'pdf' | 'xlsx') => {
    setBusy(true);
    setError(null);
    try {
      const { rows, title } = await buildRows();
      const filename = `waves-${title.replace(/[^\p{L}\p{N}-]+/gu, '-').toLowerCase()}`;
      if (format === 'json') {
        saveBytes(
          JSON.stringify(rows, null, 2),
          'application/json;charset=utf-8',
          `${filename}.json`,
        );
        return;
      }
      if (format === 'csv') {
        const columns = [
          'section',
          'date',
          'description',
          'currency',
          'amount',
          'from',
          'to',
        ] as const;
        const csv = [
          columns.join(','),
          ...safeRows(rows).map((row) => columns.map((column) => csvCell(row[column])).join(',')),
        ].join('\r\n');
        saveBytes(`\uFEFF${csv}`, 'text/csv;charset=utf-8', `${filename}.csv`);
        return;
      }
      if (format === 'xlsx') {
        // The spreadsheet writer is half a megabyte: fetched when a spreadsheet is asked for.
        const XLSX = await import('xlsx');
        const sheet = XLSX.utils.json_to_sheet(safeRows(rows));
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, t.groupsIo.sheetName);
        const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
        saveBytes(
          bytes,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          `${filename}.xlsx`,
        );
        return;
      }
      setPreparingPdf(true);
      await printStatement(
        renderExportHtml(
          rows,
          {
            title,
            generated: t.groupsIo.generatedOn.replace('{date}', new Date().toLocaleDateString()),
            kinds: {
              expense: t.groupsIo.expenses,
              balance: t.groupsIo.balances,
              settlement: t.groupsIo.settlements,
              total: t.groupsIo.total,
            },
            colDate: t.groupsIo.colDate,
            colDescription: t.groupsIo.colDescription,
            colAmount: t.groupsIo.colAmount,
            colFromTo: t.groupsIo.colFromTo,
          },
          language,
          language === 'ar',
        ),
      );
    } catch (caught) {
      if (format === 'pdf') {
        setError(t.groupsIo.pdfFailed);
        return;
      }
      setError(
        friendlyError(caught, 'web.export.download', {
          fallback: t.errors.couldNotLoad,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
      setPreparingPdf(false);
    }
  };

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.exportData.title}</h1>
        </div>
        <section className="panel">
          <p className="faint">{t.exportData.body}</p>
          <fieldset className="list">
            <legend>{t.groupsIo.include}</legend>
            {(['expenses', 'balances', 'settlements'] as const).map((key) => (
              <label className="item" key={key}>
                <input type="checkbox" checked={include[key]} onChange={() => toggle(key)} />{' '}
                {t.groupsIo[key]}
              </label>
            ))}
          </fieldset>
          <div className="people">
            <button
              type="button"
              className="btn"
              disabled={busy || none}
              onClick={() => void download('csv')}
            >
              {t.exportData.csv}
            </button>
            <button
              type="button"
              className="btn soft"
              disabled={busy || none}
              onClick={() => void download('json')}
            >
              {t.exportData.json}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || none}
              onClick={() => void download('pdf')}
            >
              {preparingPdf ? t.groupsIo.preparingPdf : t.groupsIo.pdf}
            </button>
            <button
              type="button"
              className="btn soft"
              disabled={busy || none}
              onClick={() => void download('xlsx')}
            >
              {t.groupsIo.excel}
            </button>
          </div>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}
