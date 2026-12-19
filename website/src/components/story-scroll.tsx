'use client';

import { useEffect, useRef } from 'react';

/**
 * Drives the scroll story without re-rendering: it works out which beat sits
 * on the reading line and stamps data attributes that story.css animates.
 * The line is the middle of the viewport beside a side-by-side device, or the
 * upper part of the space left under a stacked (phone-width) device.
 * Reduced motion: nothing is stamped, and the CSS shows plain stacked beats.
 */
export function StoryScroll({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    const beats = Array.from(root.querySelectorAll<HTMLElement>('[data-beat]'));
    const layers = Array.from(root.querySelectorAll<HTMLElement>('[data-i]'));
    const stage = root.querySelector<HTMLElement>('[data-stage]');
    const watch = root.querySelector<HTMLElement>('[data-watch]');
    let active = -1;
    let frame = 0;

    const apply = (i: number) => {
      if (i === active) return;
      active = i;
      beats.forEach((b, n) => b.toggleAttribute('data-on', n === i));
      layers.forEach((l) => l.toggleAttribute('data-on', Number(l.dataset.i) === i));
      const device = beats[i]?.dataset.device ?? 'phone';
      root.dataset.device = device;
      watch?.toggleAttribute('data-play', device === 'watch');
    };

    const measure = () => {
      frame = 0;
      const vh = window.innerHeight;
      const box = stage?.getBoundingClientRect();
      const beside = !box || box.height > vh * 0.8;
      const line = beside ? vh * 0.5 : box.bottom + (vh - box.bottom) * 0.4;
      let i = 0;
      beats.forEach((b, n) => {
        if (b.getBoundingClientRect().top <= line) i = n;
      });
      apply(i);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    root.dataset.live = '';
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      delete root.dataset.live;
    };
  }, []);

  return (
    <div ref={ref} className={`st-root ${className}`} data-device="phone">
      {children}
    </div>
  );
}
