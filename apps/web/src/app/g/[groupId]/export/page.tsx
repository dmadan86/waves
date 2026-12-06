'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import * as XLSX from 'xlsx';
import { PdfBuilder } from '@waves/core';
import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { useStrings } from '@/i18n-context';
import { waves } from '@/lib/waves';
import { saveBytes } from '@/lib/download';
import { buildGroupExportRows, type ExportInclude } from '@/lib/groupExport';
import { friendlyError } from '@/lib/errors';

export default function ExportPage() {
  return <AppFrame current={Section.Groups}>{() => <ExportGroup />}</AppFrame>;
}

function ExportGroup() {
  const { t } = useStrings();
  const { groupId } = useParams<{ groupId: string }>();
  const [include, setInclude] = useState<ExportInclude>({
    expenses: true,
    balances: true,
    settlements: true,
  });
  const [busy, setBusy] = useState(false);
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
    const balances = new Map<string, bigint>();
    for (const expense of active) {
      for (const item of expense.payers)
        balances.set(
          `${expense.currency}:${item.member_id}`,
          (balances.get(`${expense.currency}:${item.member_id}`) ?? 0n) + BigInt(item.amount),
        );
      for (const item of expense.shares)
        balances.set(
          `${expense.currency}:${item.member_id}`,
          (balances.get(`${expense.currency}:${item.member_id}`) ?? 0n) - BigInt(item.amount),
        );
    }
    for (const settlement of settlements.filter((row) => row.status === 'confirmed')) {
      const amount = BigInt(settlement.amount);
      const fromKey = `${settlement.currency}:${settlement.from_member_id}`;
      const toKey = `${settlement.currency}:${settlement.to_member_id}`;
      balances.set(fromKey, (balances.get(fromKey) ?? 0n) + amount);
      balances.set(toKey, (balances.get(toKey) ?? 0n) - amount);
    }
    const rows = buildGroupExportRows({
      include,
      expenses: active.map((row) => ({
        date: row.expense_date,
        description: row.description || t.groupsIo.untitled,
        currency: row.currency,
        amount: row.amount,
      })),
      settlements: settlements
        .filter((row) => row.status === 'confirmed')
        .map((row) => ({
          date: row.confirmed_at ?? row.initiated_at,
          currency: row.currency,
          amount: row.amount,
          from: names.get(row.from_member_id) ?? t.groupsIo.someone,
          to: names.get(row.to_member_id) ?? t.groupsIo.someone,
        })),
      balances: [...balances].flatMap(([key, amount]) => {
        const separator = key.indexOf(':');
        if (separator < 0) return [];
        const currency = key.slice(0, separator);
        const member = key.slice(separator + 1);
        return [{ currency, amount, member: names.get(member) ?? t.groupsIo.someone }];
      }),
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
        const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
        const csv = [
          columns.join(','),
          ...rows.map((row) => columns.map((column) => quote(row[column])).join(',')),
        ].join('\r\n');
        saveBytes(`\uFEFF${csv}`, 'text/csv;charset=utf-8', `${filename}.csv`);
        return;
      }
      if (format === 'xlsx') {
        const sheet = XLSX.utils.json_to_sheet(rows);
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
      const pdf = new PdfBuilder()
        .heading(title)
        .body(t.groupsIo.generatedOn.replace('{date}', new Date().toLocaleDateString()));
      for (const row of rows)
        pdf.body(
          `${row.section} | ${row.date} | ${row.description} | ${row.amount} ${row.currency} | ${row.from}${row.to ? ` → ${row.to}` : ''}`,
        );
      const binary = pdf.build();
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      saveBytes(bytes, 'application/pdf', `${filename}.pdf`);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.export.download', {
          fallback: t.errors.couldNotLoad,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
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
              {t.groupsIo.pdf}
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
