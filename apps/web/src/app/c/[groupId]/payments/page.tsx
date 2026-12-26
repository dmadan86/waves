'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

import { buildReimbursementPreview, MutationKind, paidToVendors } from '@waves/core';

import { CompanyFrame } from '@/components/CompanyFrame';
import { EntryRow, ErrorLine, Page, useAction, useMoney } from '@/components/company/Bits';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { b58 } from '@/lib/company/b58Strings';
import { employeeDue } from '@/lib/company/employee';
import { useLocalized } from '@/lib/company/localized';
import { paymentsHero } from '@/lib/company/moneyDates';
import { useVendorsData } from '@/lib/company/useVendors';
import { memberName, todayIso, useCompanyView } from '@/lib/company/view';
import { useSync } from '@/lib/sync';

export default function CompanyPaymentsPage() {
  const { groupId } = useParams<{ groupId: string }>();
  return (
    <CompanyFrame groupId={groupId}>
      <Payments groupId={groupId} />
    </CompanyFrame>
  );
}

function Payments({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const p = t.company.payments;
  const view = useCompanyView(groupId);
  const fmt = useMoney(view.currency);
  const { mutate } = useSync();
  const action = useAction('web.company.reimburse');
  const [all, setAll] = useState(false);
  const [tab, setTab] = useState<'tx' | 'exp'>('tx');
  const s = useLocalized(b58);
  const { vendors } = useVendorsData(groupId);

  if (!view.isAdmin) return <Page title={p.title}>{null}</Page>;

  const teamIds = new Set(view.members.filter((m) => m.id !== view.me?.id).map((m) => m.id));
  const payments = view.entries.filter(
    (e) =>
      (e.kind === 'wage_payment' ||
        e.kind === 'wages' ||
        e.kind === 'advance' ||
        e.kind === 'reimbursement') &&
      (view.isOwner || teamIds.has(e.memberId)),
  );
  const expenses = view.entries
    .filter((e) => e.kind === 'expense' && !e.deleted && (view.isOwner || teamIds.has(e.memberId)))
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  // Same inputs as the Overview's "Payments due" tile; departed people stay in.
  let toVendors = 0n;
  if (view.isOwner) for (const v of vendors.balances.values()) if (v > 0n) toVendors += v;
  const hero = paymentsHero(
    view.entries,
    view.members.filter((m) => view.isOwner || teamIds.has(m.id)).map((m) => m.id),
    todayIso(),
    toVendors,
  );
  const paidVendors = view.isOwner ? paidToVendors(vendors.lines, todayIso()).thisMonth : 0n;
  const owed = view.members
    .filter((m) => view.manageableIds.has(m.id))
    .map((m) => ({ member: m, ...employeeDue(view.entries, m.id) }))
    .filter((row) => row.due.length > 0);

  const reimburse = (memberId: string): Promise<boolean> =>
    action.run(async () => {
      const preview = buildReimbursementPreview(view.entries, {
        memberId,
        ids: employeeDue(view.entries, memberId).due.map((e) => e.id),
      });
      if (preview.claims.length === 0 || preview.payoutMinor < 0n) return;
      const versioned = (rows: readonly { id: string; version: number }[]) =>
        rows.map((e) => ({ entryId: e.id, expectedVersion: e.version }));
      await mutate(MutationKind.CompanyReimburse, groupId, {
        reimbursementId: crypto.randomUUID(),
        memberId,
        claims: versioned(preview.claims),
        adjustments: versioned(preview.adjustments),
        cutoff: preview.cutoff,
        paidOn: todayIso(),
        expectedAmountMinor: preview.payoutMinor.toString(),
        note: null,
      });
    });

  const shown = all ? payments : payments.slice(0, 5);
  return (
    <Page title={p.title}>
      <section className="panel">
        <p className="faint">{s.totalPending}</p>
        <p>
          <strong style={{ fontSize: 'var(--w-font-title, 1.5rem)' }}>{fmt(hero.pending)}</strong>
        </p>
        <p className="faint">
          {s.paidThisMonth}: {fmt(hero.paid + paidVendors)}
        </p>
        <Link className="btn soft" href={`/c/${groupId}/upcoming`}>
          {s.viewPending}
        </Link>
      </section>
      <section className="panel">
        <h2>{p.record}</h2>
        <p className="faint">{p.recordBody}</p>
        {view.suspended ? (
          <p>{t.company.common.suspended}</p>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="btn" href={`/c/${groupId}/wages`}>
              {p.payWages}
            </Link>
            <Link className="btn" href={`/c/${groupId}/entry/new?kind=advance`}>
              {p.gaveMoney}
            </Link>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>{p.reimburse}</h2>
        <ErrorLine message={action.error} />
        {owed.length === 0 ? <p className="faint">{p.noClaims}</p> : null}
        {owed.map(({ member, total }) => (
          <div key={member.id} className="item">
            <span className="grow">
              <span className="title">{memberName(member, t.company.common.someone)}</span>
              <span className="meta">{fill(p.reimburseTotal, { amount: fmt(total) })}</span>
            </span>
            {view.suspended ? null : (
              <button
                type="button"
                className="btn brand"
                disabled={action.busy || total <= 0n}
                onClick={() => void reimburse(member.id)}
              >
                {p.reimburseConfirm}
              </button>
            )}
          </div>
        ))}
      </section>

      <SegmentedTabs
        label={s.tabsLabel}
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'tx', label: s.tabTransactions },
          { value: 'exp', label: s.tabExpenses },
        ]}
      />
      <section className="panel" role="tabpanel" id={`panel-${tab}`}>
        <div className="page-head">
          <h2>{tab === 'exp' ? s.tabExpenses : p.recent}</h2>
          {tab === 'tx' && !all && payments.length > 5 ? (
            <button type="button" className="btn soft" onClick={() => setAll(true)}>
              {t.company.home.viewAll}
            </button>
          ) : null}
        </div>
        {tab === 'exp' ? (
          expenses.length === 0 ? (
            <strong>{s.expensesNone}</strong>
          ) : (
            expenses.map((entry) => (
              <EntryRow key={entry.id} view={view} entry={entry} groupId={groupId} />
            ))
          )
        ) : null}
        {tab === 'tx' && payments.length === 0 ? (
          <>
            <strong>{p.none}</strong>
            <p className="faint">{p.noneBody}</p>
          </>
        ) : null}
        {(tab === 'tx' ? shown : []).map((entry) => (
          <EntryRow key={entry.id} view={view} entry={entry} groupId={groupId} />
        ))}
      </section>
    </Page>
  );
}
