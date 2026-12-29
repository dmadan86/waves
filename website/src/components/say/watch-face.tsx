'use client';

import { useEffect, useRef, useState } from 'react';

import { afterLoad } from '@/lib/after-load';
import { dataSaver } from '@/lib/data-saver';

/**
 * The watch app on the watch's screen: an expense said, heard and added, on a loop. It loads after
 * the page has and plays only while on screen. Asked for less motion or less data, the finished
 * expense just stays there. Pressing the screen stops or starts it.
 */
export function WatchFace() {
  const ref = useRef<HTMLVideoElement>(null);
  // null: plays by itself. true or false: what the visitor chose.
  const choice = useRef<boolean | null>(null);
  const sync = useRef(() => {});
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let ready = false;
    sync.current = () => {
      const wanted = choice.current ?? (ready && !reduce.matches && !dataSaver());
      if (wanted && visible) {
        if (!video.getAttribute('src')) {
          // Browsers shrink video roughly, so a small screen gets a copy already near its size.
          const small = video.clientWidth * window.devicePixelRatio <= 256;
          video.src = `/home/watch-loop${small ? '-small' : ''}.mp4`;
        }
        video.play().catch(() => {}); // Refused by the browser: the still stays, a press retries.
      } else video.pause();
    };
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync.current();
    });
    seen.observe(video);
    const cancel = afterLoad(() => {
      ready = true;
      sync.current();
    });
    const changed = () => sync.current();
    reduce.addEventListener('change', changed);
    return () => {
      cancel();
      seen.disconnect();
      reduce.removeEventListener('change', changed);
    };
  }, []);

  return (
    <button
      type="button"
      className="say-watch-face"
      aria-label={playing ? 'Pause the watch demo' : 'Play the watch demo'}
      onClick={() => {
        choice.current = !playing;
        sync.current();
      }}
    >
      <video
        ref={ref}
        poster="/home/watch-added.webp"
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
    </button>
  );
}
