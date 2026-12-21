import Image from 'next/image';

import type { Dictionary } from '@/i18n/dictionaries';
import { site } from '@/lib/site';
import { ArrowRight } from './icons';
import { StoreBadges } from './store-badges';
import { StoryScroll } from './story-scroll';
import { WavesWatch } from './waves-watch';
import './story.css';

type T = Dictionary['story'];
type Beat = T['beats'][number];

/**
 * Real app screens (under /home/screens) for each beat, by beat id. Two names
 * play in order while the beat is on screen. `ask` is drawn (the assistant
 * chat, from the agents copy); `watch` swaps the phone for the drawn watch,
 * and the phone keeps the watch-entry screen as it fades.
 */
const SCREENS: Record<string, string[]> = {
  meet: ['home-collect'],
  voice: ['table-card', 'table-added'],
  scan: ['scan-items'],
  split: ['table-group'],
  nudge: ['friends-remind'],
  settle: ['maya-owes'],
  personal: ['money-transactions'],
  ask: [],
  offline: ['offline-saved', 'offline-synced'],
  watch: ['watch-card'],
  free: ['spaces'],
};

/**
 * "Waves, one step at a time": a launch-film style walk through the app. Text
 * beats scroll on one side (chapter, headline, chips that arrive one by one,
 * a caption); one device stays put on the other and only its screen changes.
 * On a phone the device sits on top and the beats pass beneath it.
 * The device is decorative (aria-hidden); each beat says in words what the
 * screen shows.
 */
export function Story({
  t,
  agents,
  stores,
  openWeb,
}: {
  t: T;
  agents: Dictionary['agents'];
  stores: Dictionary['stores'];
  openWeb: string;
}) {
  const ask = <AskScreen t={t} agents={agents} />;

  return (
    <section id="how" aria-labelledby="story-title" className="on-light st-section scroll-mt-20">
      <h2 id="story-title" className="sr-only">
        {t.title}
      </h2>
      <StoryScroll className="mx-auto w-full max-w-[73rem] px-5 sm:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-12">
        <div data-stage className="st-stage-wrap lg:order-2" aria-hidden="true">
          <div className="st-stage">
            <div className="st-phone">
              <div className="st-frame">
                <div className="st-screen">
                  {t.beats.map((beat, i) =>
                    beat.id === 'ask' ? (
                      <div key={beat.id} data-i={i} className="st-layer">
                        {ask}
                      </div>
                    ) : (
                      (SCREENS[beat.id] ?? []).map((name, sub) => (
                        <div
                          key={`${beat.id}-${name}`}
                          data-i={i}
                          data-sub={sub}
                          data-first={i === 0 && sub === 0 ? '' : undefined}
                          className="st-layer"
                        >
                          <Shot name={name} />
                        </div>
                      ))
                    ),
                  )}
                </div>
              </div>
            </div>
            <div data-watch className="st-watch">
              <WavesWatch className="w-full" />
            </div>
          </div>
        </div>

        <ol className="st-beats lg:order-1">
          {t.beats.map((beat, i) => (
            <BeatItem
              key={beat.id}
              beat={beat}
              i={i}
              t={t}
              ask={ask}
              cta={
                beat.id === 'free' ? (
                  <div className="mt-7 flex flex-wrap items-center gap-2.5">
                    <StoreBadges t={stores} />
                    <a
                      href={site.appUrl}
                      className="inline-flex h-11 items-center gap-2 rounded-lg bg-surface px-4 text-[0.95rem] font-semibold text-ink shadow-[var(--w-shadow-sm)] transition-colors hover:bg-raise"
                    >
                      {openWeb}
                      <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
                    </a>
                  </div>
                ) : null
              }
            />
          ))}
        </ol>
      </StoryScroll>
    </section>
  );
}

function BeatItem({
  beat,
  i,
  t,
  ask,
  cta,
}: {
  beat: Beat;
  i: number;
  t: T;
  ask: React.ReactNode;
  cta: React.ReactNode;
}) {
  const last = i === t.beats.length - 1;
  return (
    <li
      data-beat
      data-device={beat.id === 'watch' ? 'watch' : 'phone'}
      className={`st-beat flex flex-col justify-center py-10 lg:py-16 ${
        last ? 'min-h-[60svh] pb-20 lg:min-h-[85svh]' : 'min-h-[56svh] lg:min-h-[80svh]'
      }`}
    >
      <div className="max-w-[34rem]">
        <p className="flex items-center gap-2.5 text-[0.78rem] font-semibold tracking-[0.1em] text-accent uppercase rtl:tracking-normal">
          <span className="font-mono text-[0.72rem] text-ink-3" aria-hidden="true">
            {String(i + 1).padStart(2, '0')}
          </span>
          {beat.chapter}
        </p>
        <h3 className="display mt-3 text-balance text-[2.15rem] leading-[1.06] text-ink sm:text-[2.7rem] lg:text-[3.1rem]">
          {beat.title}
        </h3>
        <ul className="mt-5 flex flex-wrap gap-2">
          {beat.chips.map((chip, n) => (
            <li
              key={chip}
              style={{ '--n': n } as React.CSSProperties}
              className="st-chip inline-flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-[0.86rem] font-medium text-ink shadow-[var(--w-shadow-sm)]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <bdi>{chip}</bdi>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-[30rem] text-[1rem] leading-[1.6] text-ink-2">{beat.caption}</p>
        <p className="sr-only">
          {t.screenLabel} {beat.alt}
        </p>
        {cta}
      </div>

      {/* Reduced motion: a still device under each beat instead of the sticky one. */}
      <div className="st-inline mt-8" aria-hidden="true">
        {beat.id === 'watch' ? (
          <WavesWatch className="w-[min(13rem,55vw)]" />
        ) : (
          <div className="w-[min(14rem,60vw)]">
            <div className="st-frame">
              <div className="st-screen">
                <div className="st-layer">
                  {beat.id === 'ask' ? ask : <Shot name={(SCREENS[beat.id] ?? ['spaces'])[0]} />}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

function Shot({ name }: { name: string }) {
  return (
    <Image
      src={`/home/screens/${name}.webp`}
      width={540}
      height={1200}
      alt=""
      sizes="(min-width: 1024px) 18.5rem, 15rem"
      loading="lazy"
    />
  );
}

/** The assistant beat: a plain chat (no vendor styling) answering from Waves. */
function AskScreen({ t, agents }: { t: T; agents: Dictionary['agents'] }) {
  const ex = agents.examples[0];
  return (
    <div className="flex h-full flex-col bg-[#f5f7fb] px-[5cqw] pt-[4cqw] pb-[6cqw] text-[5cqw] text-[#0b1b33]">
      <p dir="ltr" className="flex justify-between px-[2cqw] text-[4cqw] font-semibold">
        <span>9:41</span>
        <span className="tracking-[0.2em]">•••</span>
      </p>
      <p className="mt-[4cqw] text-center text-[5cqw] font-semibold">{t.askMock.header}</p>
      <div className="st-ask-body">
        <p className="max-w-[80%] self-end rounded-[4cqw] rounded-ee-[1.2cqw] bg-[#0a66c2] px-[4cqw] py-[2.8cqw] leading-snug text-white">
          {ex.ask}
        </p>
        <p className="inline-flex items-center gap-[1.6cqw] self-start rounded-full bg-[#e4ecf6] px-[3cqw] py-[1.2cqw] text-[4cqw] font-semibold text-[#0a55a3]">
          <span className="h-[1.8cqw] w-[1.8cqw] rounded-full bg-[#0a66c2]" />
          {t.askMock.tool}
        </p>
        <div className="w-[74%] self-start rounded-[4cqw] rounded-es-[1.2cqw] bg-white px-[4cqw] py-[3cqw] shadow-[0_1px_3px_rgb(11_27_51_/_0.08)]">
          {ex.rows.map((row) => (
            <p
              key={row.k}
              className="flex justify-between gap-[6cqw] border-b border-[#e4ecf6] py-[1.6cqw] last:border-0"
            >
              <span>{row.k}</span>
              <span className="font-semibold tabular-nums">{row.v}</span>
            </p>
          ))}
        </div>
        <p className="self-start text-[4cqw] leading-snug text-[#4b5d78]">{agents.note}</p>
      </div>
      <div className="st-ask-input rounded-full border border-[#d5e1f0] bg-white" />
    </div>
  );
}
