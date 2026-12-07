'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { inquiryAmount, inquiryLabel, inquiryStatus, sortInquiries } from '@waves/core';

import { useStrings } from '@/i18n-context';
import { b56 } from '@/lib/company/b56Strings';
import { CompanyPage } from '@/lib/company/ClientParts';
import { useLocalized } from '@/lib/company/localized';
import { useClientDocs, useCompanyClients } from '@/lib/company/useClients';
import { money } from '@/lib/money';

type Filter = 'all' | 'open' | 'quoted' | 'won' | 'rejected';

/** Every inquiry the viewer may see (the same rows the client pages read), newest first. */
export default function InquiriesPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const { t, locale } = useStrings();
  const x = useLocalized(b56);
  const view = useCompanyClients(groupId);
  const docs = useClientDocs(groupId);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const co = view.company;
  const clientName = useMemo(
    () => new Map(view.clients.map((c) => [c.id, c.name])),
    [view.clients],
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortInquiries(view.inquiries)
      .map((i) => ({ i, status: inquiryStatus(i, docs), name: clientName.get(i.clientId) ?? '' }))
      .filter(
        (r) =>
          (filter === 'all' || r.status === filter) &&
          (!q || `${r.i.title} ${r.name} ${inquiryLabel(r.i.number)}`.toLowerCase().includes(q)),
      );
  }, [view.inquiries, docs, filter, query, clientName]);
  const label: Record<string, string> = {
    open: x.inqOpen,
    quoted: x.inqQuoted,
    won: x.inqWon,
    rejected: x.inqRejected,
  };
  return (
    <CompanyPage
      groupId={groupId}
      title={x.inquiriesTitle}
      back={{ href: `/c/${groupId}/more`, label: t.company.common.back }}
    >
      {!co.ready ? (
        <p className="faint">{t.company.common.loading}</p>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <input
              aria-label={x.inquiriesSearch}
              placeholder={x.inquiriesSearch}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label={x.inquiriesTitle}
              value={filter}
              onChange={(e) => setFilter(e.target.value as Filter)}
            >
              <option value="all">{t.company.clients.fAll}</option>
              {(['open', 'quoted', 'won', 'rejected'] as const).map((k) => (
                <option key={k} value={k}>
                  {label[k]}
                </option>
              ))}
            </select>
          </div>
          {rows.length === 0 ? (
            <p className="faint">{x.inquiriesEmpty}</p>
          ) : (
            <div className="list">
              {rows.map(({ i, status, name }) => {
                const amount = inquiryAmount(i, docs);
                return (
                  <Link key={i.id} className="item" href={`/c/${groupId}/inquiries/${i.id}`}>
                    <span className="grow">
                      <strong>{i.title}</strong>
                      <br />
                      <span className="faint">
                        {[inquiryLabel(i.number), name, i.inquiryDate].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span>{label[status] ?? status}</span>{' '}
                    <span>{amount == null ? '—' : money(amount, co.currency, locale)}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </CompanyPage>
  );
}
