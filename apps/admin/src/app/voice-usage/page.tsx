import Link from 'next/link';
import type { ReactNode } from 'react';

import { VoiceTrend } from '@/components/charts/VoiceTrend';
import { ShareBar } from '@/components/ShareBar';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import {
  sourceBreakdown,
  sourceDaily,
  sourceSummary,
  voiceBreakdown,
  voiceDaily,
  voiceEngines,
  voiceErrorLangs,
  voiceSummary,
  voiceTopUsers,
  type CaptureSourceName,
  type VoiceBreakdownRow,
} from '@/lib/data';
import {
  ENGINE_LABEL,
  engineClasses,
  msLabel,
  n,
  pctLabel,
  rate,
  trendPoints,
  wordLabel,
} from '@/lib/voiceUsage';

import { SourceSection, type SourceData } from './SourceSection';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90] as const;
/** The migration that adds the waves_admin_voice_* functions. */
const MIGRATION = '20270402090000_admin_voice_usage';
/** The migration that adds the Language breakdown and error x language. */
const LANG_MIGRATION = '20270407090000_voice_clip_lang';

const num = (v: number | string) => n(v).toLocaleString('en-IN');

/** Everything one Watch or Widgets section shows, read in parallel. */
async function sourceData(
  source: CaptureSourceName,
  days: number,
  show: boolean,
): Promise<SourceData> {
  const [summary, daily, platforms, versions, kinds] = await Promise.all([
    sourceSummary(source, days, show),
    sourceDaily(source, days, show),
    sourceBreakdown(source, 'platform', days, show),
    sourceBreakdown(source, 'version', days, show),
    source === 'widget' ? sourceBreakdown(source, 'kind', days, show) : Promise.resolve([]),
  ]);
  return { summary, daily, platforms, versions, kinds };
}

function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export default async function VoiceUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const asked = Number(sp.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const show = showTest(sp.test);
  const [
    summary,
    daily,
    engines,
    platforms,
    errors,
    services,
    makes,
    langs,
    errorLangs,
    top,
    watch,
    widget,
  ] = await Promise.all([
    voiceSummary(days, show),
    voiceDaily(days, show),
    voiceEngines(days, show),
    voiceBreakdown('platform', days, show),
    voiceBreakdown('error', days, show),
    voiceBreakdown('service', days, show),
    voiceBreakdown('make', days, show),
    voiceBreakdown('lang', days, show),
    voiceErrorLangs(days, show),
    voiceTopUsers(days, show),
    sourceData('watch', days, show),
    sourceData('widget', days, show),
  ]);
  const clips = n(summary?.clips);
  // Error x language when the language migration is in; else the plain error list.
  const errorRows: BreakdownRow[] =
    errorLangs.length > 0
      ? errorLangs.map((r) => ({
          value: r.error,
          sub: r.lang,
          clips: r.clips,
          people: r.people,
          errors: r.clips,
        }))
      : errors;
  const points = trendPoints(daily);
  const classes = engineClasses(engines);
  const query = (p: number) => `/voice-usage?days=${p}${show ? '&test=show' : ''}`;
  const period = `Last ${days} days`;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Growth"
        title="Voice usage"
        actions={<TestSwitch path="/voice-usage" show={show} query={{ days: String(days) }} />}
      />
      <Lede>
        How much people speak to Waves, and how well it hears them, and how much comes in from a
        watch or a home-screen widget. Counts and engine facts only: never a transcript. Phones on
        an older version send nothing. For what the voice agent did with each request, see{' '}
        <Link href="/voice-attempts">Voice attempts</Link>.
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={query(p)} aria-current={p === days ? 'page' : undefined}>
            Last {p} days
          </Link>
        ))}
      </nav>

      <div className="autofit">
        <Tile label="Clips" value={num(clips)} sub={period.toLowerCase()} />
        <Tile
          label="People using voice"
          value={num(summary?.people ?? 0)}
          sub={`${num(summary?.signed_in ?? 0)} signed in, rest by install`}
        />
        <Tile
          label="Voice expenses saved"
          value={num(summary?.voice_expenses ?? 0)}
          sub="saved to a group from voice"
        />
        <Tile
          label="Share of new expenses"
          value={pctLabel(rate(summary?.voice_expenses ?? 0, summary?.new_expenses ?? 0))}
          sub={`of ${num(summary?.new_expenses ?? 0)} group, personal and SMS`}
        />
        <Tile
          label="Correction rate"
          value={pctLabel(rate(summary?.fixes ?? 0, summary?.voice_expenses ?? 0))}
          sub={`${num(summary?.fixes ?? 0)} name or amount fixes`}
        />
        <Tile
          label="Error rate"
          value={pctLabel(rate(summary?.errors ?? 0, clips))}
          sub={`${num(summary?.errors ?? 0)} clips ended in an error`}
        />
      </div>

      <h2 className="section">Day by day</h2>
      <Card
        title="Clips, people and voice expenses"
        eyebrow={`${period}, UTC days`}
        note="People are counted per day; the same person on two days counts on both."
      >
        {clips === 0 ? (
          <Empty title="No voice clips yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <VoiceTrend points={points} />
        )}
      </Card>

      <h2 className="section">Engines</h2>
      <div className="autofit">
        {classes.map((c) => (
          <Tile
            key={c.cls}
            label={c.label}
            value={clips > 0 ? `${c.share}%` : '—'}
            sub={`${num(c.clips)} clips, ${pctLabel(rate(c.errors, c.clips))} errors`}
          />
        ))}
      </div>
      <Card
        bare
        title={`${num(clips)} clips`}
        eyebrow={period}
        note="Time is from the mic opening to the first word heard. The phone recogniser runs on the phone; cloud engines send audio over the network."
      >
        {engines.length === 0 ? (
          <Empty title="No engine data yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Clips by speech engine</caption>
              <thead>
                <tr>
                  <th scope="col">Engine</th>
                  <th scope="col" className="n">
                    Clips
                  </th>
                  <th scope="col" className="n">
                    People
                  </th>
                  <th scope="col" className="n">
                    Error rate
                  </th>
                  <th scope="col" className="n">
                    Median
                  </th>
                  <th scope="col" className="n">
                    p90
                  </th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {engines.map((e) => (
                  <tr key={e.engine}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      {ENGINE_LABEL[e.engine] ?? wordLabel(e.engine)}
                    </th>
                    <td className="n">{num(e.clips)}</td>
                    <td className="n">{num(e.people)}</td>
                    <td className="n">{pctLabel(rate(e.errors, e.clips))}</td>
                    <td className="n">{msLabel(e.median_ms)}</td>
                    <td className="n">{msLabel(e.p90_ms)}</td>
                    <td>
                      <ShareBar pct={clips > 0 ? Math.round((n(e.clips) / clips) * 100) : 0} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Breakdowns</h2>
      <div className="cols-2">
        <Breakdown
          title="Platform"
          rows={platforms}
          total={clips}
          period={period}
          empty="No clips yet"
        />
        <Breakdown
          title="Top errors"
          rows={errorRows}
          total={n(summary?.errors)}
          period={period}
          empty="No errors"
          hideErrors
        />
        <Breakdown
          title="Language"
          rows={langs}
          total={clips}
          period={`Top 10, ${period.toLowerCase()}`}
          empty="No languages yet"
          note={`The BCP-47 tag the recogniser was asked for. unknown is a clip from an app version that did not send it. (${LANG_MIGRATION})`}
        />
        <Breakdown
          title="Android speech service"
          rows={services}
          total={clips}
          period={`Top 10, ${period.toLowerCase()}`}
          empty="No Android phone-recogniser clips"
          note="Only for clips the phone recogniser heard on Android. google app is the Google app's recogniser, the one that works best."
        />
        <Breakdown
          title="Device make"
          rows={makes}
          total={clips}
          period={`Top 10, ${period.toLowerCase()}`}
          empty="No device makes yet"
        />
      </div>

      <h2 className="section">Top voice users</h2>
      <Card
        bare
        title="Signed-in people by clips"
        eyebrow={`Top 20, ${period.toLowerCase()}`}
        note="Counts only, never what was said. Signed-out clips are counted above but cannot be named."
      >
        {top.length === 0 ? (
          <Empty title="No signed-in voice users yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">People who use voice most</caption>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="n">
                    Clips
                  </th>
                  <th scope="col" className="n">
                    Voice expenses
                  </th>
                  <th scope="col" className="n">
                    Fixes
                  </th>
                  <th scope="col">Last used</th>
                </tr>
              </thead>
              <tbody>
                {top.map((u) => (
                  <tr key={u.profile_id}>
                    <th scope="row">
                      <Link href={`/people/${u.profile_id}`}>{u.display_name || 'No name'}</Link>
                    </th>
                    <td className="n">{num(u.clips)}</td>
                    <td className="n">{num(u.voice_expenses)}</td>
                    <td className="n">{num(u.fixes)}</td>
                    <td>{dateOnly(u.last_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <SourceSection source="watch" data={watch} days={days} />
      <SourceSection source="widget" data={widget} days={days} />
    </main>
  );
}

/** A breakdown row; `sub` is a second word beside the value (the language on an error). */
type BreakdownRow = VoiceBreakdownRow & { sub?: string };

function Breakdown({
  title,
  rows,
  total,
  period,
  empty,
  note,
  hideErrors,
}: {
  title: string;
  rows: BreakdownRow[];
  total: number;
  period: string;
  empty: string;
  note?: ReactNode;
  hideErrors?: boolean;
}) {
  return (
    <Card bare title={title} eyebrow={period} note={note}>
      {rows.length === 0 ? (
        <Empty title={empty} migration={MIGRATION}>
          Nothing recorded in this period.
        </Empty>
      ) : (
        <TableScroll>
          <table>
            <caption className="sr-only">Voice clips by {title.toLowerCase()}</caption>
            <thead>
              <tr>
                <th scope="col">{title}</th>
                <th scope="col" className="n">
                  Clips
                </th>
                <th scope="col" className="n">
                  People
                </th>
                {hideErrors ? null : (
                  <th scope="col" className="n">
                    Error rate
                  </th>
                )}
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.value}|${r.sub ?? ''}`}>
                  <th scope="row">
                    <code>{wordLabel(r.value)}</code>
                    {r.sub ? (
                      <>
                        {' '}
                        <code>{r.sub}</code>
                      </>
                    ) : null}
                  </th>
                  <td className="n">{num(r.clips)}</td>
                  <td className="n">{num(r.people)}</td>
                  {hideErrors ? null : <td className="n">{pctLabel(rate(r.errors, r.clips))}</td>}
                  <td>
                    <ShareBar pct={total > 0 ? Math.round((n(r.clips) / total) * 100) : 0} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Card>
  );
}
