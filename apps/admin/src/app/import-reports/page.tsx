import Link from 'next/link';

import { TestSwitch, showTest } from '@/components/TestSwitch';
import { Icon } from '@/components/icons';
import { Badge, Card, Empty, Lede, PageHeader, TableScroll } from '@/components/ui';
import { importReports } from '@/lib/data';
import {
  formatBytes,
  isSource,
  isStatus,
  SOURCE_LABEL,
  SOURCES,
  STATUS_LABEL,
  STATUS_TONE,
  STATUSES,
} from '@/lib/importReports';

export const dynamic = 'force-dynamic';

const PERIODS: Record<string, string> = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
};

type Params = { test?: string; source?: string; status?: string; days?: string };

/**
 * Failed imports.
 *
 * Every row is a file somebody chose to send from an import error, so the
 * reader that choked on it can be fixed. Nothing reaches here without that tap.
 * Text files were redacted on the phone (long digit runs, e-mails and phone
 * numbers masked) and again on the server; PDFs and photos could not be, so
 * treat those as the sensitive financial documents they are. Each is deleted
 * 30 days after it was sent.
 */
export default async function ImportReportsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const sp = await searchParams;
  const show = showTest(sp.test);
  const source = isSource(sp.source) ? sp.source : undefined;
  const status = isStatus(sp.status) ? sp.status : undefined;
  const days = PERIODS[sp.days ?? ''] ? Number(sp.days) : 30;

  const { total, rows } = await importReports({
    source,
    status,
    days,
    includeTest: show,
    limit: 200,
  });

  const query: Record<string, string> = {};
  if (source) query.source = source;
  if (status) query.status = status;
  if (sp.days) query.days = sp.days;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Failed imports"
        actions={
          <>
            <span className="small muted">
              {rows.length < total ? `Newest ${rows.length} of ${total}` : `${total}`}
            </span>
            <TestSwitch path="/import-reports" show={show} query={query} />
          </>
        }
      />

      <Lede>
        Files people chose to send when an import failed, so the reader can be fixed. Text files
        arrive with account numbers, e-mails and phone numbers masked; PDFs and photos arrive as
        they were. Every report is deleted 30 days after it was sent — download only what you need,
        and delete it once the fix is in.
      </Lede>

      <form action="/import-reports" className="filter-row" role="search">
        {show ? <input type="hidden" name="test" value="show" /> : null}
        <select name="source" defaultValue={source ?? ''} aria-label="Source">
          <option value="">Source: All</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABEL[s]}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status ?? ''} aria-label="Status">
          <option value="">Status: All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <span className="cal">
          {Icon.calendar}
          <select name="days" defaultValue={String(days)} aria-label="Period">
            {Object.entries(PERIODS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </span>
        <button type="submit" className="btn">
          Apply
        </button>
      </form>

      <Card bare>
        {rows.length === 0 ? (
          <Empty title="Nothing here" migration="20270329090000_import_reports">
            No failed imports match these filters.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Failed-import reports</caption>
              <thead>
                <tr>
                  <th scope="col">Sent</th>
                  <th scope="col">Source</th>
                  <th scope="col">File</th>
                  <th scope="col">Size</th>
                  <th scope="col">Error</th>
                  <th scope="col">App</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="muted">
                      <time dateTime={row.createdAt}>
                        {row.createdAt
                          ? new Date(row.createdAt).toLocaleString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </time>
                    </td>
                    <td>{row.source ? SOURCE_LABEL[row.source] : row.sourceRaw || '—'}</td>
                    <td className="wrap">
                      <Link href={`/import-reports/${row.id}`}>{row.fileName}</Link>
                      {row.isTest ? (
                        <>
                          {' '}
                          <Badge tone="neutral">test</Badge>
                        </>
                      ) : null}
                      <div className="small muted">
                        {row.mime}
                        {row.redacted ? ' · redacted' : ' · as sent'}
                      </div>
                    </td>
                    <td className="muted">{formatBytes(row.sizeBytes)}</td>
                    <td className="wrap">
                      <code>{row.errorCode ?? '—'}</code>
                      {row.errorStage ? (
                        <div className="small muted">at {row.errorStage}</div>
                      ) : null}
                    </td>
                    <td className="muted">
                      {row.appVersion ?? '—'}
                      {row.platform ? ` · ${row.platform}` : ''}
                    </td>
                    <td>
                      <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>
    </main>
  );
}
