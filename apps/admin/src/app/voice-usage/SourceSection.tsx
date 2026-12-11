import { VoiceTrend } from '@/components/charts/VoiceTrend';
import { ShareBar } from '@/components/ShareBar';
import { Card, Empty, TableScroll, Tile } from '@/components/ui';
import type {
  CaptureSourceName,
  SourceBreakdownRow,
  SourceDailyRow,
  SourceSummaryRow,
} from '@/lib/data';
import {
  breakdownEmpty,
  byVersionDesc,
  platformLabel,
  SOURCE_TREND_LABELS,
  sourceTrendPoints,
  WIDGET_KIND_LABEL,
} from '@/lib/sourceUsage';
import { n, pctLabel, rate } from '@/lib/voiceUsage';

/** The migration that adds the waves_admin_source_* functions. */
export const SOURCE_MIGRATION = '20270403090000_admin_watch_usage';

const num = (v: number | string) => n(v).toLocaleString('en-IN');

export interface SourceData {
  summary: SourceSummaryRow | null;
  daily: SourceDailyRow[];
  platforms: SourceBreakdownRow[];
  versions: SourceBreakdownRow[];
  kinds: SourceBreakdownRow[];
}

const COPY: Record<
  CaptureSourceName,
  {
    title: string;
    signalLabel: string;
    signalSub: (all: string, events: string) => string;
    signalNote: string;
    sendersLabel: string;
    entriesLabel: string;
  }
> = {
  watch: {
    title: 'Watch',
    signalLabel: 'Watch app in use',
    signalSub: (all) => `${all} all time, counting anyone who ever sent from a watch`,
    signalNote:
      'A phone reports its watch app once a day, the first time it hears from it. Phones on a version before this report nothing, so until the next app release this undercounts; anyone who ever sent an entry from a watch is in the all-time count either way.',
    sendersLabel: 'People sending from a watch',
    entriesLabel: 'Watch entries',
  },
  widget: {
    title: 'Widgets',
    signalLabel: 'People tapping a widget',
    signalSub: (all, events) =>
      `${events} taps; ${all} all time, counting anyone who ever saved from one`,
    signalNote:
      'Counted when a home-screen widget, iOS control or tile opens the app. Widgets placed but never tapped cannot be seen yet: that needs a native check in a later phone build. Phones on a version before this report no taps.',
    sendersLabel: 'People saving from a widget',
    entriesLabel: 'Widget entries',
  },
};

/** One source's section on the Voice usage page: headline tiles, trend and breakdowns. */
export function SourceSection({
  source,
  data,
  days,
}: {
  source: CaptureSourceName;
  data: SourceData;
  days: number;
}) {
  const copy = COPY[source];
  const s = data.summary;
  const entries = n(s?.entries);
  const period = `Last ${days} days`;
  const points = sourceTrendPoints(data.daily);
  const quiet = points.every((p) => p.clips === 0 && p.expenses === 0);

  return (
    <>
      <h2 className="section">{copy.title}</h2>
      <div className="autofit">
        <Tile
          label={copy.signalLabel}
          value={num(s?.signal_people ?? 0)}
          sub={copy.signalSub(num(s?.signal_people_all ?? 0), num(s?.signal_events ?? 0))}
        />
        <Tile
          label={copy.sendersLabel}
          value={num(s?.senders ?? 0)}
          sub={`${num(s?.senders_all ?? 0)} all time`}
        />
        <Tile label={copy.entriesLabel} value={num(entries)} sub={period.toLowerCase()} />
        <Tile
          label="By voice"
          value={num(s?.voice_entries ?? 0)}
          sub={`${pctLabel(rate(s?.voice_entries ?? 0, entries))} of entries`}
        />
        <Tile
          label="Made into an expense"
          value={pctLabel(rate(s?.made_expense ?? 0, entries))}
          sub={`${num(s?.made_expense ?? 0)} filed to a group or Personal`}
        />
      </div>

      <Card
        title={`${copy.title}: day by day`}
        eyebrow={`${period}, UTC days`}
        note={copy.signalNote}
      >
        {quiet ? (
          <Empty title={`No ${copy.title.toLowerCase()} use yet`} migration={SOURCE_MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <VoiceTrend points={points} labels={SOURCE_TREND_LABELS[source]} />
        )}
      </Card>

      <div className="cols-2">
        <SourceBreakdown
          title={source === 'watch' ? 'Apple Watch or Wear OS' : 'Platform'}
          rows={data.platforms}
          total={entries}
          period={period}
          label={(v) => platformLabel(source, v)}
          note="People by the platform of the phone's own report; entries by the owner's newest app event."
        />
        <SourceBreakdown
          title="App version"
          rows={byVersionDesc(data.versions)}
          total={entries}
          period={`Top 10, ${period.toLowerCase()}`}
          label={(v) => v}
          note="People by the version that sent the report; entries by the owner's newest app event."
        />
        {source === 'widget' ? (
          <SourceBreakdown
            title="Widget kind"
            rows={data.kinds}
            total={n(s?.signal_events)}
            period={period}
            label={(v) => WIDGET_KIND_LABEL[v] ?? v}
            byTaps
            note="Which widget, control or tile was tapped. The Android Speak widget can also save without opening the app; those entries count above but are not taps."
          />
        ) : null}
      </div>
    </>
  );
}

function SourceBreakdown({
  title,
  rows,
  total,
  period,
  label,
  note,
  byTaps,
}: {
  title: string;
  rows: SourceBreakdownRow[];
  total: number;
  period: string;
  label: (value: string) => string;
  note?: string;
  /** Kinds have taps, not entries: show taps and share of taps. */
  byTaps?: boolean;
}) {
  return (
    <Card bare title={title} eyebrow={period} note={note}>
      {rows.length === 0 || breakdownEmpty(rows) ? (
        <Empty title="Nothing yet" migration={SOURCE_MIGRATION}>
          Nothing recorded in this period.
        </Empty>
      ) : (
        <TableScroll>
          <table>
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">{title}</th>
                <th scope="col" className="n">
                  People
                </th>
                {byTaps ? (
                  <th scope="col" className="n">
                    Taps
                  </th>
                ) : (
                  <>
                    <th scope="col" className="n">
                      Sending
                    </th>
                    <th scope="col" className="n">
                      Entries
                    </th>
                  </>
                )}
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const count = byTaps ? n(r.signal_events) : n(r.entries);
                return (
                  <tr key={r.value}>
                    <th scope="row">
                      <code>{label(r.value)}</code>
                    </th>
                    <td className="n">{num(r.signal_people)}</td>
                    {byTaps ? (
                      <td className="n">{num(r.signal_events)}</td>
                    ) : (
                      <>
                        <td className="n">{num(r.senders)}</td>
                        <td className="n">{num(r.entries)}</td>
                      </>
                    )}
                    <td>
                      <ShareBar pct={total > 0 ? Math.round((count / total) * 100) : 0} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Card>
  );
}
