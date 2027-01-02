import { describe, expect, it } from 'vitest';

import { heldAnswerId } from '../src/lib/ask/arrival';
import type { AskMessage } from '../src/lib/ask/types';

const q = (id: string, at = 10) => ({ id, role: 'question', text: 'x', at }) as AskMessage;
const a = (id: string, source = 'chip', at = 10) =>
  ({ id, role: 'answer', source, at }) as unknown as AskMessage;

describe('heldAnswerId', () => {
  it('holds an instant answer until it is released', () => {
    for (const source of ['chip', 'phone', 'action', 'no_match'])
      expect(heldAnswerId([q('q1'), a('a1', source)], 5, null)).toBe('a1');
    expect(heldAnswerId([q('q1'), a('a1')], 5, 'a1')).toBeNull();
  });

  it('never holds an answer that already took time', () => {
    for (const source of ['ai', 'export'])
      expect(heldAnswerId([q('q1'), a('a1', source)], 5, null)).toBeNull();
  });

  it('never holds history, an empty chat, a question or a nudge after an answer', () => {
    expect(heldAnswerId([q('q1', 1), a('a1', 'chip', 1)], 5, null)).toBeNull();
    expect(heldAnswerId([], 5, null)).toBeNull();
    expect(heldAnswerId([q('q1'), a('a1'), q('q2')], 5, null)).toBeNull();
    expect(heldAnswerId([q('q1'), a('a1', 'ai'), a('a2', 'no_match')], 5, null)).toBeNull();
  });

  it('holds only the newest when two are asked quickly', () => {
    expect(heldAnswerId([q('q1'), a('a1'), q('q2'), a('a2')], 5, null)).toBe('a2');
  });
});
