'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';

import { CompanyFrame } from '@/components/CompanyFrame';
import { Page } from '@/components/company/Bits';
import { useStrings } from '@/i18n-context';
import { filesStrings } from '@/lib/company/b57Strings';
import { useLocalized } from '@/lib/company/localized';
import { useFollowUps } from '@/lib/company/useClients';
import { awaitingApprovals, useCompanyView } from '@/lib/company/view';

export default function CompanyMorePage() {
  const { groupId } = useParams<{ groupId: string }>();
  return (
    <CompanyFrame groupId={groupId}>
      <More groupId={groupId} />
    </CompanyFrame>
  );
}

/** The launcher for every company screen the bar does not carry, in the phone's four groups. */
function More({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const m = t.company.more;
  const files = useLocalized(filesStrings);
  const view = useCompanyView(groupId);
  const base = `/c/${groupId}`;
  const owner = view.isOwner;
  const admin = view.isAdmin;

  const followUps = useFollowUps(groupId);
  const pending = awaitingApprovals(view).length;
  const due = followUps.overdue + followUps.dueToday;

  // The phone's four groups; only screens that exist on the web.
  const sections: {
    title: string;
    links: { label: string; path: string; show: boolean; badge?: number }[];
  }[] = [
    {
      title: m.moneyIn,
      links: [
        { label: m.clients, path: 'clients', show: admin },
        { label: m.followups, path: 'followups', show: admin, badge: due },
        { label: m.tickets, path: 'tickets', show: admin },
        { label: m.bills, path: 'bills', show: admin },
      ],
    },
    {
      title: m.moneyOut,
      links: [
        { label: m.entry, path: 'entry/new', show: !view.suspended },
        { label: t.company.nav.pending, path: 'pending', show: admin, badge: pending },
        { label: m.wages, path: 'wages', show: admin },
      ],
    },
    {
      title: m.team,
      links: [
        { label: m.team, path: 'team', show: admin },
        { label: m.hierarchy, path: 'team/hierarchy', show: owner },
        { label: t.company.settings.departments, path: 'settings#departments', show: owner },
        { label: m.work, path: 'team?seg=work', show: true },
        { label: m.calendar, path: 'calendar', show: true },
        { label: m.activity, path: 'activity', show: true },
      ],
    },
    {
      title: m.books,
      links: [
        { label: m.exportData, path: 'export', show: admin },
        { label: files.title, path: 'files', show: true },
        { label: m.details, path: 'details', show: owner },
        { label: t.company.nav.budgets, path: 'budgets', show: owner },
        { label: m.importData, path: 'import', show: owner },
        { label: m.storage, path: 'storage', show: owner },
        { label: m.settings, path: 'settings', show: owner },
      ],
    },
  ];

  return (
    <Page title={m.title}>
      {sections.map((section) => {
        const links = section.links.filter((l) => l.show);
        return links.length === 0 ? null : (
          <section key={section.title} className="panel">
            <h2>{section.title}</h2>
            {links.map((l) => (
              <Link key={l.path} href={`${base}/${l.path}`} className="item">
                <span className="grow">
                  <span className="title">{l.label}</span>
                </span>
                {l.badge ? <span className="pill-badge warn">{l.badge}</span> : null}
              </Link>
            ))}
          </section>
        );
      })}
    </Page>
  );
}
