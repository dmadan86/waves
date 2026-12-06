'use client';

import { useState } from 'react';

export function rollDirection(prev: string, next: string): 'up' | 'down' | 'none' {
  const value = (text: string) => {
    const match = text.replace(/[^\d.\-−]/g, '').match(/[−-]?(?:\d+(?:\.\d*)?|\.\d+)/);
    return match ? Number(match[0].replace('−', '-')) : NaN;
  };
  const before = value(prev);
  const after = value(next);
  return !Number.isFinite(before) || !Number.isFinite(after) || before === after
    ? 'none'
    : after > before
      ? 'up'
      : 'down';
}

export function ValueTick({ text, className }: { text: string; className?: string }) {
  // Previous text kept in state and adjusted during render (no ref reads).
  const [seen, setSeen] = useState({ text, prev: text });
  if (seen.text !== text) setSeen({ text, prev: seen.text });
  const direction = rollDirection(seen.prev, text);

  return (
    <span key={text} className={`vt ${className ?? ''}`.trim()} data-roll={direction}>
      {text}
    </span>
  );
}
