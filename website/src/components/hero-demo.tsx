'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import Image from 'next/image';
import { preload } from 'react-dom';

import type { Dictionary } from '@/i18n/dictionaries';
import { afterLoad } from '@/lib/after-load';
import { dataSaver } from '@/lib/data-saver';
import { Mic } from './icons';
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
/** Real app screens (Android, demo account) for each scene's four beats. */
const SHOTS = [
  ['table-card', 'table-card', 'table-added', 'table-group'],
  ['watch-card', 'watch-card', 'watch-card', 'maya-owes'],
  ['offline-saved', 'offline-saved', 'offline-synced', 'offline-synced'],
  ['work-form', 'work-form', 'work-home', 'work-home'],
  ['home-card', 'home-card', 'home-space', 'home-space'],
];
const lastAt = (starts: number[], t: number) => starts.filter((s) => s <= t).length - 1;

const REDUCED = '(prefers-reduced-motion: reduce)';
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

const subscribeSaver = (cb: () => void) => {
  const c = (navigator as Navigator & { connection?: EventTarget }).connection;
  c?.addEventListener('change', cb);
  return () => c?.removeEventListener('change', cb);
};

const delay = (s: number) => ({ '--d': `${s}s` }) as React.CSSProperties;
const wave = [0.35, 0.6, 0.9, 0.5, 1, 0.65, 0.4];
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

type Scene<K extends keyof Demo> = { t: Demo; s: Demo[K]; beat: number };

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
  // The poster is backdrop, not the LCP (the copy over it is): keep it off the
  // high-priority queue so it does not hold back the first paint.
  preload(POSTER, { as: 'image' });
  const film = useRef<HTMLVideoElement>(null);
  const [clock, setClock] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  // Save-Data / slow link: decided in an effect so server and first client render match (poster).
  const saver = useSyncExternalStore(subscribeSaver, dataSaver, () => false);
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
  // Poster until the visitor presses play.
  const [manual, setManual] = useState(false);
  const hold = (reduced || saver) && !manual;

  const time = clock ?? (reduced ? sceneEnd(0) - 0.01 : 0);
  const scene = lastAt(CUTS, time);
  const progress = (time - CUTS[scene]) / (sceneEnd(scene) - CUTS[scene]);
  const beat = lastAt(BEATS[scene], time - CUTS[scene]);

  useEffect(() => {
    const video = film.current;
    if (!video) return;
    if (hold || !playing || (dataSaver() && !manual)) return video.pause();
    let visible = true;
    // Automatic play waits until the page has loaded and gone idle, so the film
    // never competes with the first paint; a press of play does not wait.
    let ready = manual;
    const start = () => {
      if (!visible || !ready) return;
      // The file is attached here, not in the markup, so reduced motion never downloads it.
      if (!video.getAttribute('src')) video.src = FILM;
      video.play().catch(() => {}); // refused (e.g. Low Power Mode): the poster stays
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) return video.pause();
      start();
    });
    io.observe(video);
    const cancel = afterLoad(() => {
      ready = true;
      start();
    });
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
      cancel();
      io.disconnect();
      clearInterval(tick);
    };
  }, [hold, playing, manual]);

  const seek = (i: number) => {
    setClock(reduced ? sceneEnd(i) - 0.01 : CUTS[i]);
    const video = film.current;
    if (video && video.duration >= TOTAL - 1) video.currentTime = CUTS[i];
  };

  // A new key replays the screen's entrance whenever the phone shows a different screen.
  const screen = `${scene}-${SHOTS[scene][beat]}`;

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
      >
        <track kind="captions" src="/home/hero-film.en.vtt" srcLang="en" label="English" />
      </video>
      {/* Even navy shade, darker behind the copy at the top so it reads over the film. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_bottom,rgb(6_20_43_/_0.8),rgb(6_20_43_/_0.72)_45%,rgb(6_20_43_/_0.55)_70%,rgb(6_20_43_/_0.88))]"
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
              <div key={screen} className="hd-in flex min-h-0 flex-1 flex-col">
                <Image
                  src={`/home/screens/${SHOTS[scene][beat]}.webp`}
                  width={540}
                  height={1200}
                  alt=""
                  // On screen at load (the phone sits just under the copy): do not lazy-load.
                  loading="eager"
                  className="h-full w-full object-cover object-top"
                />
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
          {
            <button
              type="button"
              aria-label={playing && !hold ? t.pause : t.play}
              onClick={() => {
                if (hold) {
                  setManual(true);
                  setPlaying(true);
                } else setPlaying((p) => !p);
              }}
              className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-white/30 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg
                viewBox="0 0 12 12"
                width="11"
                height="11"
                fill="currentColor"
                aria-hidden="true"
              >
                {playing && !hold ? (
                  <path d="M2 1h3v10H2zM7 1h3v10H7z" />
                ) : (
                  <path d="M2 1l9 5-9 5z" />
                )}
              </svg>
            </button>
          }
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
