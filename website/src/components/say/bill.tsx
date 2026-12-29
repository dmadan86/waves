'use client';

import { useEffect, useRef, useState } from 'react';

const FRIENDS = ['Maya', 'Sam', 'Tom'];
const SHARE = 21;
const AT_REST = [true, false, false];
/** What happens after the bill scrolls into view: [milliseconds, who has paid]. */
const SCRIPT: [number, boolean[]][] = [
  [0, [false, false, false]],
  [1300, [true, false, false]],
  [2900, [true, true, false]],
  [4500, [true, true, true]],
  [8000, AT_REST],
];

/** One whole receipt; each strip shows its own quarter of it. */
function Slice({ index }: { index: number }) {
  return (
    <div className="say-slice" aria-hidden="true">
      <div style={{ marginInlineStart: `${index * -100}%` }}>
        <p className="say-slice-name">Luigi’s Kitchen</p>
        <p className="say-slice-note">Lisbon trip, dinner for four</p>
        <p className="say-slice-total">$84.00</p>
      </div>
    </div>
  );
}

/**
 * A bill that tears as people pay. It plays through once each time it comes into view; the first
 * tap hands it to the visitor and it never moves by itself again.
 */
export function TearingBill() {
  const [paid, setPaid] = useState(AT_REST);
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || touched) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timers: number[] = [];
    const stop = () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers = [];
    };
    const io = new IntersectionObserver(
      (entries) => {
        stop();
        if (!entries.at(-1)?.isIntersecting || reduce.matches) return;
        timers = SCRIPT.map(([ms, state]) => window.setTimeout(() => setPaid(state), ms));
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      stop();
      io.disconnect();
    };
  }, [touched]);

  const left = paid.filter((done) => !done).length * SHARE;

  return (
    <>
      <div ref={ref} className="say-bill">
        {FRIENDS.map((name, i) => (
          <div key={name} className="say-strip" data-paid={paid[i] || undefined}>
            <Slice index={i} />
            <button
              type="button"
              aria-pressed={paid[i]}
              className="say-stub"
              onClick={() => {
                setTouched(true);
                setPaid(paid.map((done, j) => (j === i ? !done : done)));
              }}
            >
              <b>{name}</b>
              <span>
                {paid[i] ? 'paid' : 'owes'} ${SHARE}
              </span>
            </button>
          </div>
        ))}
        <div className="say-strip">
          <Slice index={3} />
          <div className="say-stub">
            <b>You</b>
            <span>paid $84</span>
          </div>
        </div>
      </div>
      {/* Announced only once it answers a tap, not while it plays by itself. */}
      <p className="say-left" aria-live={touched ? 'polite' : 'off'}>
        {left ? `$${left} to collect` : 'All settled up'}
      </p>
    </>
  );
}
