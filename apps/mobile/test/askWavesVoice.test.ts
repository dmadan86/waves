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

  it('the floating mic, tap or hold, opens Tell Waves (/voice)', () => {
    const bar = src('components/AppTabBar.tsx');
    expect(bar).toContain("pathname: '/voice'");
    expect(bar).not.toContain("pathname: '/personal/ask'");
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

  it('Tell Waves follows the reference flow with no space switcher', () => {
    const voice = src('app/voice-assistant.tsx');
    expect(voice).not.toContain('SpacePill');
    expect(voice).toContain('<TellReady');
    expect(voice).toContain('<ListeningActions');
    expect(voice).toContain('scanDoubts(');
    // Save stays off until a doubted amount is picked.
    expect(voice).toContain('disabled: !canSave || !!question');
    expect(voice).toContain('<ExpenseReviewList');
    expect(voice).toContain('<EditExpenseSheet');
    expect(voice).toContain('t.askWaves.nothingReady');
    expect(voice).toContain('t.askWaves.sayAnother');
  });
});
