'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { Chat } from '@/lib/mcp-guide';

const TYPE_MS = 32;
const HOLD_MS = 4200;

/**
 * Chat-style mock: the question types out, a tool chip appears, the answer
 * shows, then the next prompt. Auto-plays only while on screen; with
 * prefers-reduced-motion it shows the chosen chat fully and never animates.
 * Visitors can pick any prompt; picking one stops the auto-play.
 */
const query = '(prefers-reduced-motion: reduce)';
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(query);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
/** Server and first paint say "reduced": the full text, no animation, until the browser says otherwise. */
const useStill = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => true,
  );

export function McpDemo({ chats }: { chats: Chat[] }) {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [done, setDone] = useState(false);
  const still = useStill();
  const chat = chats[i];
  const onDone = useCallback(() => setDone(true), []);

  useEffect(() => {
    if (still || !auto || !done) return;
    const t = setTimeout(() => {
      setDone(false);
      setI((n) => (n + 1) % chats.length);
    }, HOLD_MS);
    return () => clearTimeout(t);
  }, [done, auto, still, chats.length]);

  const pick = (n: number) => {
    setAuto(false);
    setDone(false);
    setI(n);
  };

  return (
    <div lang="en" className="grid gap-4 lg:grid-cols-[17rem_1fr]">
      <ul
        className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible"
        aria-label="Example prompts"
      >
        {chats.map((c, n) => (
          <li key={c.ask} className="shrink-0 lg:shrink">
            <button
              type="button"
              onClick={() => pick(n)}
              aria-pressed={n === i}
              className={`w-60 rounded-xl px-3 py-2 text-start text-[0.8rem] leading-[1.4] transition-colors lg:w-full ${
                n === i
                  ? 'bg-accent-wash font-semibold text-accent'
                  : 'bg-chip text-ink-2 hover:text-ink'
              }`}
            >
              {c.ask}
            </button>
          </li>
        ))}
      </ul>
      <div
        className="min-h-[19rem] rounded-2xl bg-surface p-4 shadow-[var(--w-shadow-card)] sm:p-5"
        aria-live="polite"
      >
        <Typing key={i} text={chat.ask} still={still} onDone={onDone} />
        {done || still ? (
          <div className="mcp-demo-in mt-4 max-w-[92%]">
            <p className="flex flex-wrap gap-1.5" aria-label="Tools used">
              {chat.steps.map((s) => (
                <code
                  key={s}
                  className="rounded-md bg-chip px-2 py-0.5 font-mono text-[0.72rem] text-ink-2"
                >
                  {s}
                </code>
              ))}
            </p>
            <div className="mt-2 rounded-2xl rounded-es-md bg-chip px-3.5 py-3 text-[0.88rem] leading-[1.6] text-ink">
              {chat.answer.map((line, n) => (
                <p key={line} className={n > 0 ? 'mt-1' : ''}>
                  {line}
                </p>
              ))}
              {chat.foot ? <p className="mt-2 text-[0.76rem] text-ink-3">{chat.foot}</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Typing({ text, still, onDone }: { text: string; still: boolean; onDone: () => void }) {
  const [n, setN] = useState(0);
  const full = still || n >= text.length;
  useEffect(() => {
    if (full) {
      onDone();
      return;
    }
    const t = setTimeout(() => setN((v) => v + 1), TYPE_MS);
    return () => clearTimeout(t);
  }, [n, full, onDone]);
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-ee-md bg-accent px-3.5 py-2 text-[0.88rem] leading-[1.5] text-accent-ink">
        {full ? text : text.slice(0, n)}
        {!full ? (
          <span className="ms-0.5 inline-block h-3.5 w-0.5 animate-pulse bg-accent-ink align-middle" />
        ) : null}
      </p>
    </div>
  );
}
