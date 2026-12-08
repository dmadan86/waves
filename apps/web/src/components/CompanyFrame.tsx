'use client';

/**
 * The frame every company page sits in: the app shell plus the company's own bar
 * (Home · Team · Payments · Vendors · More), mirroring the phone.
 * Employees get no bar; they have one screen. Everything else links in through `/more`.
 */

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { useStrings } from '@/i18n-context';
import { barTabFor, type BarTab } from '@/lib/company/barTab';
import { useCompanyView } from '@/lib/company/view';
import { useSync } from '@/lib/sync';

export function CompanyFrame({ groupId, children }: { groupId: string; children: ReactNode }) {
  return (
    <AppFrame current={Section.Companies}>
      {() => <Inner groupId={groupId}>{children}</Inner>}
    </AppFrame>
  );
}

function Inner({ groupId, children }: { groupId: string; children: ReactNode }) {
  const { t } = useStrings();
  const { hydrated } = useSync();
  const view = useCompanyView(groupId);
  const pathname = usePathname();
  const base = `/c/${groupId}`;
  // The companies list marks the company last opened.
  useEffect(() => {
    try {
      localStorage.setItem('waves.currentCompany', groupId);
    } catch {
      // private mode: the marker just does not show
    }
  }, [groupId]);

  if (!view.ready) {
    return (
      <div className="app-body">
        <div className="app-main">
          <p className="faint">{hydrated ? t.company.common.notFound : t.company.common.loading}</p>
        </div>
      </div>
    );
  }

  const bar: { key: BarTab; href: string; label: string }[] = [
    { key: 'home', href: base, label: t.company.nav.overview },
    { key: 'team', href: `${base}/team`, label: t.company.nav.team },
    { key: 'payments', href: `${base}/payments`, label: t.company.nav.payments },
    { key: 'vendors', href: `${base}/vendors`, label: t.company.more.vendors },
    { key: 'more', href: `${base}/more`, label: t.company.nav.more },
  ];
  const current = barTabFor(pathname, base);

  return (
    <>
      {view.isAdmin ? (
        <nav className="tabs" aria-label={t.company.nav.label} style={{ margin: '12px 16px 0' }}>
          {bar.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="tab"
              aria-selected={current === item.key}
              aria-current={current === item.key ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {view.directoryFailed ? (
        <p className="error" role="alert" style={{ margin: '12px 16px 0' }}>
          {t.company.common.couldNotLoad}
        </p>
      ) : null}
      {children}
    </>
  );
}
