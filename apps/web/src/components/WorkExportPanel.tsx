'use client';

/** Team > Work > Export: a period, one of the phone's four task reports, PDF (print) or Excel. Only the tasks the viewer already sees. */
import { useState } from 'react';
import { materialiseCompanyProjects, type MirrorWorkTask } from '@waves/core';

import { useStrings } from '@/i18n-context';
import { b513 } from '@/lib/company/b513Strings';
import { companyExportSheets, renderCompanyExportHtml } from '@/lib/company/export';
import { useLocalized } from '@/lib/company/localized';
import { printHtml } from '@/lib/company/print';
import { memberName, todayIso, type CompanyMember } from '@/lib/company/view';
import { buildWorkReport, workRange, type WorkReport } from '@/lib/company/workExport';
import { NO_QUEUE, useSync } from '@/lib/sync';

const REPORTS: readonly WorkReport[] = ['list', 'person', 'site', 'overdue'];

export function WorkExportPanel({
  groupId,
  company,
  tasks,
  people,
  onClose,
}: {
  groupId: string;
  company: string;
  /** What the viewer may already see. */
  tasks: readonly MirrorWorkTask[];
  people: readonly CompanyMember[];
  onClose: () => void;
}) {
  const { t, locale } = useStrings();
  const e = t.company.docs.export;
  const w = useLocalized(b513);
  const { mirror } = useSync();
  const [preset, setPreset] = useState<'week' | 'month'>('week');
  const [report, setReport] = useState<WorkReport>('list');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = todayIso();
  const names: Record<WorkReport, string> = {
    list: w.layoutList,
    person: w.layoutPerson,
    site: w.layoutSite,
    overdue: w.layoutOverdue,
  };

  const make = async (format: 'pdf' | 'xlsx') => {
    setError(false);
    try {
      const projects = materialiseCompanyProjects(mirror, NO_QUEUE, { groupId });
      const model = buildWorkReport({
        report,
        tasks,
        ...workRange(preset, today),
        today,
        company,
        generatedOn: today,
        locale,
        personName: (id) =>
          memberName(
            people.find((p) => p.id === id),
            '',
          ),
        siteName: (id) => projects.find((p) => p.id === id)?.name ?? '',
        labels: {
          titles: {
            list: e.exportTasks,
            person: e.workRepPerson,
            site: e.workRepSite,
            overdue: e.workRepOverdue,
          },
          number: e.workColNumber,
          task: e.workColTitle,
          person: e.workPerson,
          site: e.workSite,
          date: e.workColDate,
          status: e.workColStatus,
          open: e.workColOpen,
          done: e.workDone,
          overdue: e.workOverdue,
          total: e.workColTotal,
          completion: e.workCompletion,
          daysLate: e.workDaysLate,
          noSite: e.workNoSite,
          statuses: {
            todo: e.workTodo,
            doing: e.workDoing,
            done: e.workDone,
            blocked: e.workBlocked,
          },
        },
      });
      if (format === 'pdf') printHtml(renderCompanyExportHtml(model, e.none));
      else {
        // The spreadsheet writer is half a megabyte: fetched when a spreadsheet is asked for.
        setBusy(true);
        const XLSX = await import('xlsx');
        const book = XLSX.utils.book_new();
        for (const sheet of companyExportSheets(model))
          XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(sheet.rows), sheet.name);
        XLSX.writeFile(book, `waves-tasks-${report}.xlsx`);
      }
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const choice = <T extends string>(
    items: readonly [T, string][],
    value: T,
    set: (v: T) => void,
    name: string,
  ) => (
    <div role="radiogroup" aria-label={name} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          className={value === k ? 'btn brand' : 'btn soft'}
          onClick={() => set(k)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <section className="panel" aria-label={w.exportTasks}>
      <h3>{w.exportTasks}</h3>
      <span className="field-label">{e.workExportRange}</span>
      {choice(
        [
          ['week', w.thisWeek],
          ['month', w.thisMonth],
        ],
        preset,
        setPreset,
        e.workExportRange,
      )}
      <span className="field-label">{e.workReportType}</span>
      {choice(
        REPORTS.map((r) => [r, names[r]] as [WorkReport, string]),
        report,
        setReport,
        e.workReportType,
      )}
      {error ? (
        <p className="error" role="alert">
          {e.g_exportFailed}
        </p>
      ) : null}
      <p>
        <button type="button" className="btn brand" onClick={() => make('pdf')}>
          {e.print}
        </button>{' '}
        <button
          type="button"
          className="btn soft"
          disabled={busy}
          onClick={() => void make('xlsx')}
        >
          {e.g_excel}
        </button>{' '}
        <button type="button" className="btn soft" onClick={onClose}>
          {w.cancel}
        </button>
      </p>
    </section>
  );
}
