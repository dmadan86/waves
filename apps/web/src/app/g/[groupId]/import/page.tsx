'use client';

/**
 * Import expenses into this group from a CSV, a spreadsheet or a Splitwise
 * export. The file is read and checked in the browser; nothing is written until
 * every row has been seen. The write is `waves_import_into_group` under one
 * batch id, with every row id chosen once, so a retry replays instead of
 * duplicating. Steps: file, columns (plain sheets only), people, review, result.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import {
  buildTemplateCsv,
  detectLayout,
  draftFromTable,
  type CurrencyCode,
  type DetectedLayout,
  type ImportDraft,
  type TableRead,
} from '@waves/core';
import { type Expense, type GroupRow, type Member } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import {
  COLUMN_CHOICES,
  GHOST,
  GroupImportFileError,
  buildReview,
  choiceForColumn,
  ensureIds,
  existingFromExpenses,
  importRows,
  importSourceFor,
  layoutIsReadable,
  matchByName,
  remapColumn,
  tableFromBytes,
  writeImport,
  type ColumnChoice,
} from '@/lib/groupImport';
import { money } from '@/lib/money';
import { supabase, waves } from '@/lib/waves';

type Step = 'file' | 'columns' | 'people' | 'review' | 'result';

export default function ImportPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = params?.groupId ?? '';
  return (
    <AppFrame current={Section.Groups}>
      {({ profileId }) => <GroupImport key={groupId} groupId={groupId} profileId={profileId} />}
    </AppFrame>
  );
}

function GroupImport({ groupId, profileId }: { groupId: string; profileId: string }) {
  const { t, locale } = useStrings();
  const s = t.groupsTools.importFile;
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<Step>('file');
  const [error, setError] = useState<string | null>(null);

  const [table, setTable] = useState<TableRead | null>(null);
  const [fileKind, setFileKind] = useState<'csv' | 'xlsx'>('csv');
  const [layout, setLayout] = useState<DetectedLayout | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    expenses: number;
    settlements: number;
    ghosts: number;
  } | null>(null);
  // Chosen once per import so a retry is a replay.
  const batchId = useRef(crypto.randomUUID());
  const rowIds = useRef<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [row, people, list] = await Promise.all([
          waves.groupRow(groupId),
          waves.members(groupId),
          waves.expenses(groupId),
        ]);
        if (!active) return;
        setGroup(row);
        setMembers(people.filter((member) => !member.left_at));
        setExpenses(list);
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.import.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [groupId, t.errors.couldNotLoad, t.errors.offline]);

  const currency = (group?.default_currency ?? 'INR') as CurrencyCode;
  const refs = useMemo(
    () => members.map((member) => ({ id: member.id, name: displayName(member) })),
    [members],
  );
  const me = members.find((member) => member.profile_id === profileId)?.id ?? null;

  const draft: ImportDraft | null = useMemo(
    () =>
      table && layout
        ? draftFromTable(table, layout, {
            country: group?.country_code ?? null,
            defaultCurrency: currency,
          })
        : null,
    [table, layout, group?.country_code, currency],
  );

  const review = useMemo(
    () =>
      draft
        ? buildReview({
            draft,
            mapping,
            members: refs,
            groupCurrency: currency,
            importerMemberId: me,
            existing: existingFromExpenses(expenses),
            ticks,
          })
        : null,
    [draft, mapping, refs, currency, me, expenses, ticks],
  );

  const onFile = async (file: File) => {
    setError(null);
    try {
      const loaded = tableFromBytes(new Uint8Array(await file.arrayBuffer()), file.name);
      const detected = detectLayout(loaded.table, {
        members: refs.map((ref) => ref.name),
        country: group?.country_code ?? null,
      });
      setTable(loaded.table);
      setFileKind(loaded.kind);
      setLayout(detected);
      setTicks({});
      // A plain sheet gets the column check; a Splitwise or Waves export is exact already.
      if (detected.kind === 'generic' || !layoutIsReadable(detected)) setStep('columns');
      else toPeople(loaded.table, detected);
    } catch (caught) {
      setError(
        caught instanceof GroupImportFileError
          ? s.fileProblems[caught.failure]
          : t.errors.couldNotLoad,
      );
    }
  };

  const toPeople = (tbl: TableRead, lay: DetectedLayout) => {
    const names = draftFromTable(tbl, lay, {
      country: group?.country_code ?? null,
      defaultCurrency: currency,
    }).people;
    setMapping((previous) => {
      const matches = matchByName(names, refs);
      const next: Record<string, string> = {};
      for (const name of names) {
        const value = previous[name] ?? matches[name];
        if (value !== undefined) next[name] = value;
      }
      return next;
    });
    setStep('people');
  };

  const commit = async () => {
    if (!review || !draft || !layout) return;
    setBusy(true);
    setError(null);
    rowIds.current = ensureIds(
      review.selected.map((row) => row.key),
      rowIds.current,
      () => crypto.randomUUID(),
    );
    const rows = importRows(review, rowIds.current);
    try {
      const totals = await writeImport(supabase, {
        groupId,
        batchId: batchId.current,
        source: importSourceFor(layout.kind, fileKind),
        people: review.people,
        ...rows,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setResult(totals);
      setStep('result');
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.import.write', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const template = () => {
    const csv = buildTemplateCsv(
      refs.map((ref) => ref.name),
      currency,
    );
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'waves-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!ready) return <SkeletonRows rows={4} />;
  if (!group)
    return (
      <p role="alert" className="error">
        {error ?? t.errors.couldNotLoad}
      </p>
    );

  const header = table && layout ? (table.rows[layout.headerRow] ?? []) : [];
  const peopleNames = draft?.people ?? [];
  const everyoneMapped = peopleNames.every((name) => mapping[name] !== undefined);

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{s.title}</h1>
          <div className="sub">{group.name?.trim() || s.sub}</div>
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        {step === 'file' ? (
          <section className="panel">
            <p className="faint">{s.intro}</p>
            <label className="field">
              <span className="field-label">{s.chooseFile}</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onFile(file);
                }}
              />
            </label>
            <button type="button" className="btn soft" onClick={template}>
              {s.template}
            </button>
          </section>
        ) : null}

        {step === 'columns' && table && layout ? (
          <section className="panel">
            <h2>{s.columnsTitle}</h2>
            <p className="faint">{s.columnsBody}</p>
            {header.map((cell, column) => (
              <label key={column} className="field">
                <span className="field-label">{cell || `#${column + 1}`}</span>
                <select
                  value={choiceForColumn(layout, column)}
                  onChange={(event) =>
                    setLayout(
                      remapColumn(layout, header, column, event.target.value as ColumnChoice),
                    )
                  }
                >
                  {COLUMN_CHOICES.map((choice) => (
                    <option key={choice} value={choice}>
                      {s.columns[choice]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {!layoutIsReadable(layout) ? (
              <p role="alert" className="error">
                {s.columnsNeeded}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn"
                disabled={!layoutIsReadable(layout)}
                onClick={() => toPeople(table, layout)}
              >
                {s.next}
              </button>
              <button type="button" className="btn soft" onClick={() => setStep('file')}>
                {s.back}
              </button>
            </div>
          </section>
        ) : null}

        {step === 'people' && draft ? (
          <section className="panel">
            <h2>{s.peopleTitle}</h2>
            <p className="faint">{s.peopleBody}</p>
            {peopleNames.length === 0 ? (
              <p role="alert" className="error">
                {s.noPeople}
              </p>
            ) : null}
            {peopleNames.map((name) => (
              <label key={name} className="field">
                <span className="field-label">{name}</span>
                <select
                  value={mapping[name] ?? ''}
                  onChange={(event) =>
                    setMapping((current) => ({ ...current, [name]: event.target.value }))
                  }
                >
                  <option value="" disabled>
                    {s.choose}
                  </option>
                  <option value={GHOST}>{s.newPerson}</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {displayName(member)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn"
                disabled={!everyoneMapped || peopleNames.length === 0}
                onClick={() => setStep('review')}
              >
                {s.next}
              </button>
              <button
                type="button"
                className="btn soft"
                onClick={() => setStep(layout?.kind === 'generic' ? 'columns' : 'file')}
              >
                {s.back}
              </button>
            </div>
          </section>
        ) : null}

        {step === 'review' && review ? (
          <section className="panel">
            <h2>{s.reviewTitle}</h2>
            <p className="meta">
              {fill(s.reviewSummary, {
                count: review.selected.length,
                total: money(review.total, currency, locale),
              })}
            </p>
            <div className="list">
              {review.rows.map((row) => (
                <label key={row.key} className="item" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={row.ticked}
                    disabled={!row.selectable}
                    onChange={(event) =>
                      setTicks((current) => ({ ...current, [row.key]: event.target.checked }))
                    }
                    aria-label={row.description}
                  />
                  <span className="grow">
                    <span className="title">{row.description || s.noDescription}</span>
                    <span className="meta">
                      {row.date ?? ''}
                      {row.status === 'duplicate' ? ` · ${s.duplicate}` : ''}
                      {row.status === 'wont' ? ` · ${s.wontImport}` : ''}
                      {row.issues.length > 0 ? ` · ${row.issues[0]!.message}` : ''}
                    </span>
                  </span>
                  {row.amount !== null ? (
                    <span className="title">{money(row.amount, row.currency, locale)}</span>
                  ) : null}
                </label>
              ))}
            </div>
            {progress && busy ? (
              <p className="meta" role="status">
                {fill(s.progress, { done: progress.done, total: progress.total })}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn"
                disabled={busy || review.selected.length === 0}
                onClick={() => void commit()}
              >
                {busy ? s.importing : fill(s.importN, { count: review.selected.length })}
              </button>
              <button
                type="button"
                className="btn soft"
                disabled={busy}
                onClick={() => setStep('people')}
              >
                {s.back}
              </button>
            </div>
          </section>
        ) : null}

        {step === 'result' && result ? (
          <section className="panel">
            <h2>{s.doneTitle}</h2>
            <p>
              {fill(s.doneBody, {
                expenses: result.expenses,
                settlements: result.settlements,
                ghosts: result.ghosts,
              })}
            </p>
            <Link className="btn" href={`/g/${groupId}`}>
              {s.openGroup}
            </Link>
          </section>
        ) : null}
      </div>
      <aside className="detail" />
    </div>
  );
}

/** A member's name for a list, from the lean member read. */
function displayName(member: {
  profile: { display_name: string | null } | null;
  ghost_name: string | null;
}): string {
  return member.profile?.display_name ?? member.ghost_name ?? '?';
}
