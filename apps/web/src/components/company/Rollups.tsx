'use client';

/** What needs a person beyond claims: vendor bills to confirm, unpaid bills, blocked tasks, people not marked today. */
import Link from 'next/link';
import { unpaidBills } from '@waves/core';

import { fill } from '@/i18n';
import { pendingWords } from '@/lib/company/b5Pending';
import { useCompanyDocs } from '@/lib/company/useCompanyDocs';
import { useVendorsData } from '@/lib/company/useVendors';
import { pendingBillsOf } from '@/lib/company/vendors';
import { useWorkdayCounts } from '@/lib/company/workday';
import { useLocalized } from '@/lib/company/localized';

export function useRollups(groupId: string) {
  const w = useLocalized(pendingWords);
  const vendors = useVendorsData(groupId);
  const docs = useCompanyDocs(groupId);
  const { blocked, unmarked } = useWorkdayCounts(groupId);
  const base = `/c/${groupId}`;
  const rows = [
    { n: pendingBillsOf(vendors.vendors).length, label: w.vendorBills, href: `${base}/vendors` },
    { n: unpaidBills(docs.docs).length, label: w.unpaidBills, href: `${base}/bills` },
    { n: blocked, label: w.blockedTasks, href: `${base}/team?seg=work` },
    { n: unmarked, label: w.unmarked, href: `${base}/team?seg=attendance` },
  ].filter((r) => r.n > 0);
  return rows.map((r) => ({ ...r, text: fill(r.label, { n: r.n }) }));
}

export function Rollups({ groupId }: { groupId: string }) {
  const rows = useRollups(groupId);
  const w = useLocalized(pendingWords);
  if (rows.length === 0) return null;
  return (
    <section className="panel" aria-label={w.attention}>
      <h2>{w.attention}</h2>
      {rows.map((r) => (
        <Link key={r.href} href={r.href} className="item">
          <span className="grow">
            <span className="title">{r.text}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
