import { describe, expect, it } from 'vitest';
import { drawablePhase } from '../src/lib/voicePhasePure';

describe('drawable voice phase', () => {
  it.each([
    ['review', { drafts: 0, answer: false, saved: false, agent: false }, 'listening'],
    ['answer', { drafts: 1, answer: false, saved: false, agent: false }, 'listening'],
    ['saved', { drafts: 1, answer: true, saved: false, agent: false }, 'listening'],
    ['agent', { drafts: 1, answer: true, saved: true, agent: false }, 'listening'],
    ['review', { drafts: 1, answer: false, saved: false, agent: false }, 'review'],
  ] as const)('maps %s with available data to %s', (phase, have, expected) => {
    expect(drawablePhase(phase, have)).toBe(expected);
  });
});
