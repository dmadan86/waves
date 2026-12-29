'use client';

import { useEffect } from 'react';

/** Everything that arrives as it is scrolled to. say.css holds how each one moves. */
const ARRIVES =
  '.say-quote, .say-card, .say-place, .say-film, .say-rise, .say-chips, .say-chat, .say-wrist';

const REACH = 140; // how near the pointer has to be to push a bubble, px
const PUSH = 42; // how far the nearest bubble moves, px

/**
 * The home page's motion: spoken lines come in a word at a time, cards and phones rise as they
 * are scrolled to, the bubbles step out of the pointer's way, and the header takes the colour of
 * the section under it.
 *
 * The page is complete without any of it. Hiding starts only once this runs, never for something
 * already on screen (it would blink), and not at all when reduced motion is asked for.
 */
export function SayMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.say');
    if (!root) return;
    const off: (() => void)[] = [];

    const items = [...root.querySelectorAll<HTMLElement>(ARRIVES)];
    for (const el of items) {
      if (el.getBoundingClientRect().top < window.innerHeight) el.dataset.in = '';
    }
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.in = '';
          seen.unobserve(entry.target);
        }
      },
      { threshold: 0.2 },
    );
    items.forEach((el) => seen.observe(el));
    off.push(() => seen.disconnect());

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const setMotion = () => root.toggleAttribute('data-motion', !reduce.matches);
    setMotion();
    reduce.addEventListener('change', setMotion);
    off.push(() => reduce.removeEventListener('change', setMotion));

    // Bubbles: mouse and trackpad only. offsetLeft/Top ignore the push itself, so none chases its own shift.
    const cloud = root.querySelector<HTMLElement>('.say-cloud');
    if (cloud && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const place = (pointer: PointerEvent | null) => {
        const box = cloud.getBoundingClientRect();
        for (const bubble of cloud.children as HTMLCollectionOf<HTMLElement>) {
          let x = 0;
          let y = 0;
          if (pointer && !reduce.matches) {
            const dx = box.left + bubble.offsetLeft + bubble.offsetWidth / 2 - pointer.clientX;
            const dy = box.top + bubble.offsetTop + bubble.offsetHeight / 2 - pointer.clientY;
            const gap = Math.hypot(Math.max(0, Math.abs(dx) - bubble.offsetWidth / 2), dy);
            const force = Math.max(0, 1 - gap / REACH) ** 2 * PUSH;
            const length = Math.hypot(dx, dy) || 1;
            x = (dx / length) * force;
            y = (dy / length) * force;
          }
          bubble.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        }
      };
      const leave = () => place(null);
      cloud.addEventListener('pointermove', place);
      cloud.addEventListener('pointerleave', leave);
      off.push(() => {
        cloud.removeEventListener('pointermove', place);
        cloud.removeEventListener('pointerleave', leave);
      });
    }

    // The header reads each section's own background, so colours live only in the CSS.
    const header = document.querySelector<HTMLElement>('.say-header');
    if (header) {
      const bands = [...root.querySelectorAll<HTMLElement>('[data-band]')];
      let frame = 0;
      const paint = () => {
        frame = 0;
        const y = header.offsetHeight / 2;
        const under = bands.filter((band) => band.getBoundingClientRect().top <= y).at(-1);
        if (!under) return;
        header.style.setProperty('--say-bar', getComputedStyle(under).backgroundColor);
        header.dataset.tone = under.dataset.band;
      };
      const queue = () => {
        frame ||= requestAnimationFrame(paint);
      };
      paint();
      window.addEventListener('scroll', queue, { passive: true });
      window.addEventListener('resize', queue);
      off.push(() => {
        cancelAnimationFrame(frame);
        window.removeEventListener('scroll', queue);
        window.removeEventListener('resize', queue);
      });
    }

    return () => off.forEach((stop) => stop());
  }, []);

  return null;
}
