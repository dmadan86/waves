import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(`${__dirname}/../src/${p}`, 'utf8');

describe('Tell Waves redesign wiring', () => {
  const voice = read('app/voice.tsx');
  it('composes the spec components on one screen', () => {
    for (const part of [
      '<TellReady',
      '<ListeningActions',
      '<ExpenseReviewList',
      '<ExpenseClarification',
      '<EditExpenseSheet',
      '<SessionReceipt',
    ])
      expect(voice).toContain(part);
  });
  it('keeps the type field above the keyboard on Android too', () => {
    expect(voice).toContain('behavior="padding"');
  });
  it('never drafts an expense from a reminder', () => {
    expect(voice).toContain("detectMoneyIntent(transcript)?.kind === 'remind'");
    expect(voice).toContain('t.askWaves.notAnExpense');
  });
  it('Ask Waves: Enter sends, discard and undo leave a line, family credits line has no chips', () => {
    expect(read('app/personal/ask.tsx')).toContain('submitBehavior="submit"');
    expect(read('components/ask/AskExpenseCard.tsx')).toContain('s.undone');
    expect(read('components/ask/AskExtras.tsx')).toContain('creditsBlockedPlain');
  });
  it('the companion art is separate from its motion', () => {
    expect(read('components/companion/WavesCompanion.tsx')).toContain("from './DropArt'");
    expect(read('components/companion/WavesCompanion.tsx')).toContain('useReducedMotion');
  });
});
