'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import { CompanyFrame } from '@/components/CompanyFrame';
import { activityText, ActivityRows } from '@/components/company/Activity';
import { Page } from '@/components/company/Bits';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { useStrings } from '@/i18n-context';
import { b58 } from '@/lib/company/b58Strings';
import { filterActivity } from '@/lib/company/activityFilter';
import { useLocalized } from '@/lib/company/localized';
import { groupByDay, localDay, type ActivityGroup } from '@/lib/company/activity';
import { useCompanyActivity } from '@/lib/company/activityHook';
import { todayIso } from '@/lib/company/view';

type Filter = 'all' | ActivityGroup;

export default function CompanyActivityPage() {
  const { groupId } = useParams<{ groupId: string }>();
  return (
    <CompanyFrame groupId={groupId}>
      <Feed groupId={groupId} />
    </CompanyFrame>
  );
}

function Feed({ groupId }: { groupId: string }) {
  const { t, locale } = useStrings();
  const a = t.company.activity;
  const { events, ready } = useCompanyActivity(groupId);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const s = useLocalized(b58);
  const present = useMemo(() => new Set(events.map((e) => e.group)), [events]);
  const tabs = useMemo(
    () =>
      (
        [
          { value: 'all', label: a.all },
          { value: 'money', label: a.money },
          { value: 'attendance', label: a.attendance },
          { value: 'tasks', label: a.tasks },
          { value: 'people', label: a.people },
          { value: 'vendors', label: a.vendors },
        ] as const
      ).filter((o) => o.value === 'all' || present.has(o.value)),
    [a, present],
  );
  // A filter whose events have gone falls back to all.
  const current: Filter = filter === 'all' || present.has(filter) ? filter : 'all';
  const shown = useMemo(
    () =>
      groupByDay(
        filterActivity(
          current === 'all' ? events : events.filter((e) => e.group === current),
          { query, from, to },
          (e) => activityText(a, e),
        ),
      ),
    [events, current, query, from, to, a],
  );
  const today = todayIso();
  const yesterday = localDay(new Date(`${today}T12:00:00`).getTime() - 24 * 60 * 60 * 1000);
  const label = (day: string): string =>
    day === today
      ? a.today
      : day === yesterday
        ? a.yesterday
        : new Date(`${day}T12:00:00`).toLocaleDateString(locale, { dateStyle: 'medium' });

  return (
    <Page title={a.title}>
      {tabs.length > 2 ? (
        <SegmentedTabs tabs={tabs} value={current} onChange={setFilter} label={a.title} />
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={s.search}
          aria-label={s.search}
        />
        <label>
          {s.activityFrom}{' '}
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {s.activityTo}{' '}
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {from || to ? (
          <button
            type="button"
            className="btn soft"
            onClick={() => {
              setFrom('');
              setTo('');
            }}
          >
            {s.activityClear}
          </button>
        ) : null}
      </div>
      {ready && shown.length === 0 ? <p className="faint">{a.empty}</p> : null}
      {shown.map((d) => (
        <section key={d.day} className="panel">
          <h3>{label(d.day)}</h3>
          <ActivityRows groupId={groupId} events={d.events} />
        </section>
      ))}
    </Page>
  );
}
