import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { routeAsk } from '../src/lib/ask/route';
import { alternativesFor, rememberAlternatives } from '../src/lib/ask/heardAlternatives';

const src = (path: string): string => readFileSync(join(__dirname, '../src', path), 'utf8');

describe('Ask Waves voice entry', () => {
  it('reads a spoken expense as an addExpense action', () => {
    const route = routeAsk('dinner 800 with Ravi', { today: '2026-12-19' });
    expect(route.source).toBe('action');
    if (route.source === 'action') expect(route.action.kind).toBe('addExpense');
  });

  it('the floating mic, tap or hold, opens Ask Waves listening and never /voice', () => {
    const bar = src('components/AppTabBar.tsx');
    expect(bar).toContain("pathname: '/personal/ask'");
    expect(bar).toContain("listen: '1'");
    expect(bar).not.toContain("pathname: '/voice'");
    expect(bar).not.toContain('HoldVoiceHost');
  });

  it('listen=1 listens at once and the sentence is sent as the message with no Send tap', () => {
    const ask = src('app/personal/ask.tsx');
    expect(ask).toContain("useState(listen === '1')");
    expect(ask).toContain('onSentence={sentence}');
    expect(ask).toMatch(/setListening\(false\);\s*void chat\.ask\(said/);
    // The personal chat confirms an expense inline; Family and Company keep the hand-off.
    expect(ask).toContain('inlineExpense={!space}');
  });

  it('keeps the recogniser alternatives for the expense card by their words', () => {
    rememberAlternatives(' chai thirty ', ['chai thirty', 'chai dirty']);
    expect(alternativesFor('chai thirty')).toEqual(['chai thirty', 'chai dirty']);
    expect(alternativesFor('never said')).toEqual([]);
  });
});
