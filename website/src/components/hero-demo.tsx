'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import Image from 'next/image';
import { preload } from 'react-dom';

import type { Dictionary } from '@/i18n/dictionaries';
import { Mic } from './icons';
import { WaveMark } from './logo';
import './hero-demo.css';

type Demo = Dictionary['hero']['demo'];

const FILM = '/home/hero-film.mp4';
const POSTER = '/home/hero-film.jpg';
/** Where each scene starts in the film, and the film's length, in seconds. */
const CUTS = [0, 10, 20, 28, 36];
const TOTAL = 44;
const sceneEnd = (i: number) => CUTS[i + 1] ?? TOTAL;
/**
 * When each of a scene's four screens starts, in seconds from its cut, timed to
 * the film: the rider checks his watch at 17–19 s (it reads "saved"), the
 * trekker's phone buzzes at 25 s (back online), the owner's at 32 s (the push).
 */
const BEATS = [
  [0, 2.5, 5, 7.5],
  [0, 4.5, 6.5, 7.8],
  [0, 2, 5, 6.2],
  [0, 1.8, 4, 5.6],
  [0, 2.5, 4.5, 6.3],
];
/** Real app screens (Android, demo account) for each scene's four beats; "At work" is still drawn. */
const SHOTS = [
  ['table-card', 'table-card', 'table-added', 'table-group'],
  ['watch-card', 'watch-card', 'watch-card', 'maya-owes'],
  ['offline-saved', 'offline-saved', 'offline-synced', 'offline-synced'],
  [],
  ['home-card', 'home-card', 'home-space', 'home-space'],
];
const lastAt = (starts: number[], t: number) => starts.filter((s) => s <= t).length - 1;

const REDUCED = '(prefers-reduced-motion: reduce)';
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

const delay = (s: number) => ({ '--d': `${s}s` }) as React.CSSProperties;
const wave = [0.35, 0.6, 0.9, 0.5, 1, 0.65, 0.4];
const tones = ['#4DA3F5', '#F5B544', '#10B981', '#8CBFF2'];
const wallpaper = 'bg-[linear-gradient(160deg,#0A2249,#0D2C5C_55%,#1A73CF)] text-white';
const card = 'hd-in rounded-2xl border border-[#D5E1F0] bg-white p-3';
const button =
  'rounded-lg bg-[#0A66C2] px-3 py-1.5 text-center text-[0.78rem] font-medium text-white';
const muted = 'text-[0.75rem] text-[#4B5D78]';

const Wave = () => (
  <span className="hd-wave shrink-0">
    {wave.map((h, i) => (
      <i key={i} style={{ '--h': h, ...delay(i * 0.07) } as React.CSSProperties} />
    ))}
  </span>
);

const Done = ({ children, d = 0 }: { children: ReactNode; d?: number }) => (
  <p
    style={delay(d)}
    className="hd-in flex items-start gap-1.5 text-[0.78rem] font-medium text-[#047857]"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7" pathLength={1} className="hd-draw" />
    </svg>
    {children}
  </p>
);

type Fresh = { item: string; amount: string; tag?: string; warn?: boolean };

/**
 * One group's screen as the app shows it: header, a headline number, the
 * ledger, then whatever the scene adds. `fresh` is the row the scene just wrote.
 */
function App({
  title,
  label,
  amount,
  rows,
  fresh,
  banner,
  bar,
  children,
}: {
  title: string;
  label: string;
  amount: string;
  rows: string[][];
  fresh?: Fresh | false;
  banner?: ReactNode;
  bar?: number;
  children?: ReactNode;
}) {
  return (
    <>
      <p className="flex items-center gap-2 border-b border-[#D5E1F0] bg-white px-4 pt-10 pb-2.5 text-[0.9rem] font-medium">
        <WaveMark className="h-5 w-5 shrink-0" />
        {title}
        <span className="ms-auto flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
          {tones.slice(0, 3).map((c) => (
            <i
              key={c}
              className="h-5 w-5 rounded-full ring-2 ring-white"
              style={{ background: c }}
            />
          ))}
        </span>
      </p>
      {banner}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
        <div className="rounded-2xl bg-[#0A66C2] px-3.5 py-2.5 text-white">
          <p className="text-[0.72rem] text-[#D9E9FB]">{label}</p>
          <p key={amount} className="hd-in font-mono text-[1.45rem] leading-tight font-medium">
            {amount}
          </p>
          {bar !== undefined && (
            <p className="mt-1.5 mb-1 h-1.5 overflow-hidden rounded-full bg-white/25">
              <i
                className="block h-full rounded-full bg-white transition-[width] duration-700 motion-reduce:transition-none"
                style={{ width: `${bar}%` }}
              />
            </p>
          )}
        </div>
        <div className="divide-y divide-[#E4ECF6] rounded-2xl border border-[#D5E1F0] bg-white px-3">
          {fresh && (
            <p className="hd-in flex items-center gap-2 py-2">
              <span className="min-w-0 font-medium">
                {fresh.item}
                {fresh.tag && (
                  <span
                    key={fresh.tag}
                    className={`hd-in block text-[0.68rem] font-normal ${fresh.warn ? 'text-[#B45309]' : 'text-[#047857]'}`}
                  >
                    {fresh.tag}
                  </span>
                )}
              </span>
              <span className="ms-auto font-mono font-medium">{fresh.amount}</span>
            </p>
          )}
          {rows.map(([item, value]) => (
            <p key={item} className="flex items-center gap-2 py-2 text-[#4B5D78]">
              {item}
              <span className="ms-auto font-mono">{value}</span>
            </p>
          ))}
        </div>
        {children}
      </div>
    </>
  );
}

/** Somebody else's lock screen with the push they get. */
const Lock = ({ title, body, now }: { title: string; body: string; now: string }) => (
  <div className={`flex flex-1 flex-col items-center px-3 pt-16 ${wallpaper}`}>
    <p className="font-display text-[3.4rem] leading-none font-extralight">9:41</p>
    <div
      style={delay(0.3)}
      className="hd-in mt-8 w-full rounded-2xl bg-white/95 p-3 text-start text-[#08182E]"
    >
      <p className={`${muted} flex items-center gap-1.5`}>
        <WaveMark className="h-4 w-4" />
        Waves
        <span className="ms-auto">{now}</span>
      </p>
      <p className="mt-1.5 font-semibold">{title}</p>
      <p className={muted}>{body}</p>
    </div>
  </div>
);

type Scene<K extends keyof Demo> = { t: Demo; s: Demo[K]; beat: number };

/** Scene 4: staff photograph a receipt; the owner gets the push and approves. */
function Work({ s, beat, now }: Scene<'work'> & { now: string }) {
  if (beat === 0)
    return (
      <div className="grid flex-1 place-items-center bg-[#020A18]">
        <div className="relative w-[62%] space-y-2.5 overflow-hidden rounded-md bg-white p-4">
          <i className="block h-2 w-1/2 rounded bg-[#08182E]" />
          {['70%', '55%', '80%', '45%'].map((w) => (
            <i key={w} className="block h-1.5 rounded bg-[#B7C8DE]" style={{ width: w }} />
          ))}
          <p className="flex justify-between border-t border-dashed border-[#B7C8DE] pt-2 font-mono text-[0.8rem] font-medium">
            {s.item}
            <span>{s.amount}</span>
          </p>
          <i className="hd-scan absolute inset-x-0 top-0 h-0.5 bg-[#4DA3F5] shadow-[0_0_12px_2px_#4DA3F5]" />
        </div>
      </div>
    );
  if (beat === 2) return <Lock title={s.notifTitle} body={s.notifBody} now={now} />;
  return (
    <App
      title={s.group}
      label={s.pending}
      amount={s.amount}
      rows={s.rows}
      fresh={beat === 1 && { ...s, tag: s.pending, warn: true }}
    >
      {beat === 1 && <Done>{s.sent}</Done>}
      {beat === 3 && (
        <div className={card}>
          <p className="flex items-baseline justify-between gap-3 font-medium">
            {s.who} · {s.item}
            <span className="font-mono text-[1.05rem]">{s.amount}</span>
          </p>
          <p className={`${button} hd-press mt-2.5 mb-2`} style={delay(0.6)}>
            {s.approve}
          </p>
          <Done d={1}>{s.approved}</Done>
        </div>
      )}
    </App>
  );
}

/** Scene 2, wrist: say it, and it is saved for review (a watch entry is not split from the wrist). */
function Watch({ w, beat, on }: { w: Demo['watch']; beat: number; on: boolean }) {
  return (
    <div
      className={`absolute -end-12 bottom-8 z-10 transition-[opacity,scale] duration-500 motion-reduce:transition-none sm:-end-44 sm:bottom-28 ${on ? '' : 'scale-90 opacity-0'}`}
    >
      <i className="absolute inset-x-6 -top-7 -bottom-7 -z-10 rounded-2xl bg-[#14325F]" />
      <div className="h-[11.5rem] w-[9.5rem] rounded-[2.3rem] bg-[#0B1B33] p-1.5 shadow-[0_24px_60px_rgb(0_0_0_/_0.55)] ring-1 ring-white/25">
        <div
          key={beat === 0 ? 'say' : 'saved'}
          className={`hd-in flex h-full flex-col items-center justify-center gap-2 rounded-[1.9rem] bg-black p-2.5 text-center text-[0.8rem] text-white ${on && beat === 0 ? 'hd-live' : ''}`}
        >
          {beat === 0 ? (
            <>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#0A66C2]">
                <Mic className="h-5 w-5" />
              </span>
              <span className="text-[#8CBFF2]">
                <Wave />
              </span>
              <span className="hd-typed font-medium">“{w.say}”</span>
            </>
          ) : (
            <>
              <span className="text-[#6EE7B7]">
                <Done>{w.saved}</Done>
              </span>
              <span className="text-[0.7rem] text-[#BFD2EC]">{w.savedNote}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The hero's moving parts: the background film, a phone (and, in scene 2, a
 * watch) whose screens follow the film, and the scene timeline. One clock
 * drives everything: the film's own time while it plays, otherwise a timer,
 * so the demo still runs if the film is refused or fails to load.
 * Reduced motion shows the poster and each scene's finished state.
 */
export function HeroStage({ t, children }: { t: Demo; children: ReactNode }) {
  preload(POSTER, { as: 'image', fetchPriority: 'high' });
  const film = useRef<HTMLVideoElement>(null);
  const [clock, setClock] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );

  const time = clock ?? (reduced ? sceneEnd(0) - 0.01 : 0);
  const scene = lastAt(CUTS, time);
  const progress = (time - CUTS[scene]) / (sceneEnd(scene) - CUTS[scene]);
  const beat = lastAt(BEATS[scene], time - CUTS[scene]);

  useEffect(() => {
    const video = film.current;
    if (!video) return;
    if (reduced || !playing) return video.pause();
    let visible = true;
    // The file is attached here, not in the markup, so reduced motion never downloads it.
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) return video.pause();
      if (!video.getAttribute('src')) video.src = FILM;
      video.play().catch(() => {}); // refused (e.g. Low Power Mode): the poster stays
    });
    io.observe(video);
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      if (!visible) return;
      const synced = !video.paused && video.duration >= TOTAL - 1;
      setClock((prev) => (synced ? video.currentTime : ((prev ?? 0) + dt) % TOTAL));
    }, 200);
    return () => {
      io.disconnect();
      clearInterval(tick);
    };
  }, [reduced, playing]);

  const seek = (i: number) => {
    setClock(reduced ? sceneEnd(i) - 0.01 : CUTS[i]);
    const video = film.current;
    if (video && video.duration >= TOTAL - 1) video.currentTime = CUTS[i];
  };

  // A new key replays the screen's entrance whenever the phone shows a different screen.
  const screen = `${scene}-${scene === 3 ? beat : SHOTS[scene][beat]}`;

  return (
    <section className="on-dark relative isolate overflow-hidden bg-[#06142B] text-white">
      <video
        ref={film}
        muted
        loop
        playsInline
        preload="metadata"
        poster={POSTER}
        aria-hidden="true"
        tabIndex={-1}
        className="absolute inset-0 -z-20 h-full w-full object-cover"
      />
      {/* Light navy scrim so the film shows; the copy brings its own darker pool (hero.tsx). */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_bottom,rgb(6_20_43_/_0.66),rgb(6_20_43_/_0.55)_22%,rgb(6_20_43_/_0.55)_70%,rgb(6_20_43_/_0.88))]"
      />
      {children}

      <div className="mx-auto w-full max-w-[52rem] px-4 pt-10 pb-10 sm:px-8">
        <div
          role="img"
          aria-label={t.label}
          className="relative mx-auto w-[16.5rem] text-start text-[0.85rem] text-[#08182E]"
        >
          <div className="h-[31rem] rounded-[2.7rem] bg-[#0B1B33] p-2 shadow-[0_40px_100px_rgb(0_0_0_/_0.6)] ring-1 ring-white/25">
            <div className="relative flex h-full flex-col overflow-hidden rounded-[2.2rem] bg-[#F6FAFF]">
              {scene === 3 && (
                <i className="absolute top-2 left-1/2 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-[#0B1B33]" />
              )}
              <div key={screen} className="hd-in flex min-h-0 flex-1 flex-col">
                {scene === 3 ? (
                  <Work t={t} s={t.work} beat={beat} now={t.watch.now} />
                ) : (
                  <Image
                    src={`/home/screens/${SHOTS[scene][beat]}.webp`}
                    width={540}
                    height={1200}
                    alt=""
                    className="h-full w-full object-cover object-top"
                  />
                )}
              </div>
            </div>
          </div>
          <Watch w={t.watch} beat={scene === 1 ? beat : 0} on={scene === 1} />
        </div>

        <div role="group" aria-label={t.nav} className="mt-7 flex flex-wrap items-start gap-x-2">
          <ol className="grid min-w-0 flex-1 grid-cols-5">
            {t.steps.map((label, i) => (
              <li key={label} className="min-w-0">
                <button
                  type="button"
                  aria-current={i === scene ? 'step' : undefined}
                  onClick={() => seek(i)}
                  className="block w-full cursor-pointer rounded-md py-2 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span className="flex items-center">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full border ${i === scene ? 'border-white bg-white ring-4 ring-[#4DA3F5]/50' : i < scene ? 'border-[#4DA3F5] bg-[#4DA3F5]' : 'border-white/70'}`}
                    />
                    <span className="relative mx-1.5 h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
                      {i <= scene && (
                        <span
                          className="hd-fill absolute inset-0 bg-[#4DA3F5]"
                          style={{ transform: `scaleX(${i < scene || reduced ? 1 : progress})` }}
                        />
                      )}
                    </span>
                  </span>
                  <span
                    className={`mt-2 block pe-2 text-[0.88rem] leading-tight [overflow-wrap:anywhere] max-sm:sr-only ${i === scene ? 'font-medium text-white' : 'text-[#D3E3F7]'}`}
                  >
                    {label}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {!reduced && (
            <button
              type="button"
              aria-label={playing ? t.pause : t.play}
              onClick={() => setPlaying((p) => !p)}
              className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-white/30 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg
                viewBox="0 0 12 12"
                width="11"
                height="11"
                fill="currentColor"
                aria-hidden="true"
              >
                {playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M2 1l9 5-9 5z" />}
              </svg>
            </button>
          )}
          {/* Phones have no room for five labels: only the current one shows. */}
          <p aria-hidden="true" className="w-full text-[0.88rem] font-medium sm:hidden">
            <span className="font-mono text-[#A8D0F8]">
              {scene + 1}/{t.steps.length}
            </span>{' '}
            {t.steps[scene]}
          </p>
        </div>
      </div>
    </section>
  );
}
