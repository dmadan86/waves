'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { preconnect } from 'react-dom';

import { ASSETS_URL } from '@/lib/assets';
import { afterLoad } from '@/lib/after-load';
import { dataSaver } from '@/lib/data-saver';

/**
 * A silent looping film. The poster is a real, correctly sized image (so it,
 * not the film, is what paints first and counts as the page's LCP); the film
 * is attached only after the page has loaded and gone idle, and only when it
 * is near the viewport. It plays only while on screen and never by itself
 * when the visitor asked for reduced motion (the poster stays). A play/pause
 * button is always present so motion can be stopped or started.
 * Files live in the public R2 bucket under videos/ as `<name>.mp4` and
 * `<name>.jpg` (the poster); upload with infra/art/publish.sh.
 */
const BASE = `${ASSETS_URL}/videos`;
// Generic, Waves-blue re-renders, served from the site itself (public/films) under new
// names so the live R2 files stay untouched until the new films are published there.
const V2 = new Set([
  'companies-team',
  'companies-allowance',
  'home-agents',
  'home-wearables',
  'home-offline-sync',
  'home-offline-voice',
  'personal-transactions',
  'blog-offline',
  'blog-backup',
  'blog-family',
]);
const url = (name: string, ext: 'mp4' | 'jpg') =>
  V2.has(name) ? `/films/${name}-v2.${ext}` : `${BASE}/${name}.${ext}`;

const buttonLabels: Record<string, { play: string; pause: string }> = {
  en: { play: 'Play video', pause: 'Pause video' },
  ta: { play: 'வீடியோவை இயக்கு', pause: 'வீடியோவை இடைநிறுத்து' },
  hi: { play: 'वीडियो चलाएँ', pause: 'वीडियो रोकें' },
  ar: { play: 'تشغيل الفيديو', pause: 'إيقاف الفيديو مؤقتًا' },
  de: { play: 'Video abspielen', pause: 'Video anhalten' },
  id: { play: 'Putar video', pause: 'Jeda video' },
};

export function LazyVideo({
  name,
  label,
  className = '',
  priority = false,
}: {
  name: string;
  label: string;
  /** Must carry the shape (`aspect-video` or `aspect-square`). */
  className?: string;
  /** The film is the page's first image: preload its poster at high priority (LCP). */
  priority?: boolean;
}) {
  // The film itself comes from the asset host; open the connection early.
  if (!V2.has(name)) preconnect(ASSETS_URL);
  const square = /\baspect-square\b/.test(className);
  const ref = useRef<HTMLVideoElement>(null);
  // null = automatic (visible and motion allowed); true/false = the visitor chose.
  const choice = useRef<boolean | null>(null);
  const sync = useRef<() => void>(() => {});
  const [playing, setPlaying] = useState(false);
  // The film covers the poster only once it has a frame to show.
  const [shown, setShown] = useState(false);
  const [lang, setLang] = useState('en');

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setLang(document.documentElement.lang.split('-')[0]);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Poster only (the button still plays) on reduced motion, Save-Data or a slow link.
    const auto = () => !reduce.matches && !dataSaver();
    let visible = false;
    let near = false;
    let ready = false; // the page has loaded and gone idle
    const attach = () => {
      if (!video.getAttribute('src')) video.src = url(name, 'mp4'); // MP4 only: WebM failed in Chrome
    };
    sync.current = () => {
      // Automatic play waits for the page to load; a visitor's choice does not.
      const want = choice.current ?? (ready && auto());
      if (want && (near || visible)) attach(); // fetch a little ahead of the viewport
      if (want && visible)
        video.play().catch(() => {}); // refused: the button can retry
      else video.pause();
    };
    const nearIo = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        sync.current();
      },
      { rootMargin: '300px' },
    );
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync.current();
      },
      { threshold: 0.25 },
    );
    nearIo.observe(video);
    io.observe(video);
    const cancel = afterLoad(() => {
      ready = true;
      sync.current();
    });
    const onChange = () => sync.current();
    reduce.addEventListener('change', onChange);
    return () => {
      cancel();
      nearIo.disconnect();
      io.disconnect();
      reduce.removeEventListener('change', onChange);
    };
  }, [name]);

  const text = buttonLabels[lang] ?? buttonLabels.en;
  const frame = `block w-full rounded-2xl bg-chip object-cover ${className}`;

  return (
    <div className="relative">
      <Image
        src={url(name, 'jpg')}
        alt=""
        width={square ? 1080 : 1920}
        height={1080}
        sizes={square ? '(min-width: 640px) 34rem, 100vw' : '(min-width: 1168px) 68rem, 100vw'}
        preload={priority}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        className={`${frame} shadow-[var(--w-shadow-card)]`}
      />
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onPlaying={() => setShown(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={`${frame} absolute inset-0 h-full transition-opacity duration-300 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`}
      >
        {/* The blog films already carry their captions in the picture. */}
        <track
          kind="captions"
          src={`/films/${name}.en.vtt`}
          srcLang="en"
          label="English"
          default={!name.startsWith('blog-')}
        />
      </video>
      <button
        type="button"
        aria-label={playing ? text.pause : text.play}
        onClick={() => {
          choice.current = !playing;
          const video = ref.current;
          if (!video) return;
          if (choice.current) {
            if (!video.getAttribute('src')) video.src = url(name, 'mp4');
            video.play().catch(() => {});
          } else video.pause();
        }}
        className="absolute end-3 bottom-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
          {playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
        </svg>
      </button>
    </div>
  );
}
