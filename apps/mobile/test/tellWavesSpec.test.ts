import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(`${__dirname}/../src/${p}`, 'utf8');

describe('Tell Waves redesign wiring', () => {
  const voice = read('app/voice-assistant.tsx');
  it('composes the spec components on one screen', () => {
    for (const part of [
      '<TellReady',
      '<ListeningActions',
      '<ExpenseReviewList',
      '<ExpenseClarification',
      '<EditExpenseSheet',
      '<SavedConfirmation',
    ])
      expect(voice).toContain(part);
  });
  it('listening has one Finish speaking: no tap-anywhere handler, no Cancel button (header X cancels)', () => {
    const block = voice.slice(
      voice.indexOf('<ListeningActions'),
      voice.indexOf('<ListeningActions') + 200,
    );
    expect(block).not.toContain('onCancel');
    expect(block).not.toContain('cancelLabel');
    expect(voice).not.toContain('t.askWaves.tapToFinish');
    expect(voice).toContain('finishLabel={t.askWaves.finishSpeaking}');
  });
  it('the tab bar draws nothing over Tell Waves while a hold keeps the mic alive', () => {
    const bar = read('components/AppTabBar.tsx');
    expect(bar).toContain('const holdOnly = (hidden || suppressed) && holding;');
    expect(bar).toContain('holdOnly ? { opacity: 0 } : null');
    expect(bar).toContain('{holdOnly ? null : <UpdateBar />}');
  });
  it('listening stays "Listening" once begun, and the heard words show once', () => {
    expect(read('components/ask/ListeningStage.tsx')).toContain(
      "(began && stage?.status === 'starting')",
    );
    expect(voice).toContain("(phase === 'review' || phase === 'agent') && stageSettled");
  });
  it('shows live voice bars under the manta, from the real level only', () => {
    const stage = read('components/ask/ListeningStage.tsx');
    expect(stage).toContain("stage?.level && stage.status === 'listening' ? <ListeningBars");
    const bars = read('components/ask/ListeningBars.tsx');
    expect(bars).toContain('4 + level.value * MAX * reach * wobble');
    expect(bars).toContain('reduce ? still : level');
  });
  it('the mic never waits for the 3D model, which loads after interactions and is cached', () => {
    const model = read('lib/voice/mantaModel.ts');
    expect(model).toContain('if (!ready) await afterInteractions();');
    expect(model).toContain('parsed ??= parse()');
    expect(read('components/AppTabBar.tsx')).toContain('warmMantaModel();');
  });
  it('a single agent expense reads as the compact review row', () => {
    const panel = read('components/VoiceAgentPanel.tsx');
    expect(panel).toContain('<ExpenseReviewList');
    expect(panel).toContain('t.askWaves.saveOneTotal');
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

  it('keeps the doubts it just found (cleared before the new rows, never after)', () => {
    const voice = read('app/voice-assistant.tsx');
    expect(voice).toContain('setSplitHints({});\n    setDrafts(toDraftsChecked(result));');
    expect(voice).not.toContain('setDrafts(toDraftsChecked(result));\n    setDoubts({});');
  });
  it('mounts the error state and keeps no stale thread on Tell Waves', () => {
    const voice = read('app/voice-assistant.tsx');
    expect(voice).toContain('<VoiceSessionError');
    expect(voice).not.toContain('<AskWavesThread');
    expect(voice).toContain('savedTally');
  });
});
