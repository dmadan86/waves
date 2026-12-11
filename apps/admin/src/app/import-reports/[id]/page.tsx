import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';

import { CsrfField } from '@/components/CsrfField';
import { Badge, Card, Check, Field, Lede, Outcome, PageHeader } from '@/components/ui';
import { guardMutation } from '@/lib/csrf';
import {
  deleteImportReport,
  importReport,
  importReportDownloadUrl,
  isImportReportId,
  updateImportReport,
} from '@/lib/data';
import {
  daysLeft,
  formatBytes,
  isTextMime,
  NOTE_MAX,
  SOURCE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  STATUSES,
} from '@/lib/importReports';

export const dynamic = 'force-dynamic';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

/** Outside the component: lint treats Date.now in render as impure. */
function remaining(expiresAt: string | null): number | null {
  return daysLeft(expiresAt, Date.now());
}

/**
 * One failed-import report.
 *
 * The download link is minted on the click, server-side, and is good for five
 * minutes: the browser is sent straight to it, so it never sits in a page, a
 * query string or the history of this console.
 */
export default async function ImportReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  if (!isImportReportId(id)) notFound();
  const report = await importReport(id);
  if (!report) notFound();
  const { error, saved } = await searchParams;
  const back = `/import-reports/${id}`;
  const left = remaining(report.expiresAt);

  async function download(formData: FormData) {
    'use server';
    let url: string | null = null;
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      url = await importReportDownloadUrl(id);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    if (failure || !url) redirect(`${back}?error=${encodeURIComponent(failure ?? 'No link.')}`);
    redirect(url);
  }

  async function triage(formData: FormData) {
    'use server';
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      await updateImportReport(
        id,
        String(formData.get('status') ?? ''),
        String(formData.get('note') ?? ''),
      );
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    if (failure) redirect(`${back}?error=${encodeURIComponent(failure)}`);
    revalidatePath('/import-reports');
    revalidatePath(back);
    redirect(`${back}?saved=1`);
  }

  async function remove(formData: FormData) {
    'use server';
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      if (formData.get('confirm') !== 'yes') throw new Error('Tick the box to confirm the delete.');
      await deleteImportReport(id);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    if (failure) redirect(`${back}?error=${encodeURIComponent(failure)}`);
    revalidatePath('/import-reports');
    redirect('/import-reports');
  }

  const redacted = report.redacted && isTextMime(report.mime);

  return (
    <main className="page">
      <PageHeader
        eyebrow="Failed imports"
        title={report.fileName}
        actions={
          <>
            <Badge tone={STATUS_TONE[report.status]}>{STATUS_LABEL[report.status]}</Badge>
            <Link className="btn btn-quiet" href="/import-reports">
              All reports
            </Link>
          </>
        }
      />
      <Outcome error={error} done={saved ? 'Saved.' : undefined} />

      <Lede>
        {redacted
          ? 'This file was redacted on the phone and again on the server: runs of six or more digits, e-mails and phone numbers are masked.'
          : 'This file was sent as it was. PDFs and photos cannot be redacted on the phone, so it may hold account numbers, names and addresses — handle it as a bank statement.'}{' '}
        {left === null
          ? ''
          : left === 0
            ? 'It is due to be deleted now.'
            : `It is deleted automatically in ${left} day${left === 1 ? '' : 's'}.`}
      </Lede>

      <div className="cols-2">
        <Card title="What failed">
          <dl>
            <dt>Source</dt>
            <dd>{report.source ? SOURCE_LABEL[report.source] : report.sourceRaw || '—'}</dd>
            <dt>Error code</dt>
            <dd>
              <code>{report.errorCode ?? '—'}</code>
            </dd>
            <dt>Stage</dt>
            <dd>{report.errorStage ?? '—'}</dd>
            <dt>Message</dt>
            <dd className="wrap">{report.errorMessage ?? '—'}</dd>
            <dt>App</dt>
            <dd>
              {report.appVersion ?? '—'} · {report.platform ?? '—'} · {report.locale ?? '—'}
            </dd>
          </dl>
        </Card>

        <Card title="The file">
          <dl>
            <dt>Type</dt>
            <dd>{report.mime}</dd>
            <dt>Size</dt>
            <dd>{formatBytes(report.sizeBytes)}</dd>
            <dt>Redacted</dt>
            <dd>{redacted ? 'Yes' : 'No — sent as it was (PDF or photo)'}</dd>
            <dt>SHA-256</dt>
            <dd>
              <code className="wrap">{report.sha256 ?? '—'}</code>
            </dd>
            <dt>Sent</dt>
            <dd>{when(report.createdAt)}</dd>
            <dt>Deleted after</dt>
            <dd>{when(report.expiresAt)}</dd>
            <dt>Account</dt>
            <dd>
              <code>{report.profileId ?? '—'}</code>
              {report.isTest ? (
                <>
                  {' '}
                  <Badge tone="neutral">test</Badge>
                </>
              ) : null}
            </dd>
          </dl>
          <form action={download} className="form">
            <CsrfField />
            <button type="submit" className="btn">
              Download (link valid 5 minutes)
            </button>
          </form>
        </Card>

        <Card title="Triage" note="Nobody is notified of a change.">
          <form action={triage} className="form">
            <CsrfField />
            <Field label="Status">
              <select name="status" defaultValue={report.status}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note" hint={`up to ${NOTE_MAX} characters`} full>
              <textarea
                name="note"
                rows={4}
                maxLength={NOTE_MAX}
                defaultValue={report.adminNote ?? ''}
              />
            </Field>
            <button type="submit" className="btn">
              Save
            </button>
          </form>
        </Card>

        <Card
          title="Delete now"
          note="Removes the file from storage and this report. It cannot be undone."
        >
          <form action={remove} className="form">
            <CsrfField />
            <Check name="confirm" value="yes" label="Yes, delete this file" />
            <button type="submit" className="btn btn-danger">
              Delete report and file
            </button>
          </form>
        </Card>
      </div>
    </main>
  );
}
