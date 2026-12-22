import { describe, expect, it } from 'vitest';

import { amountDisplay } from '@/components/voice/DraftRow';
import { LiveTranscript } from '@/components/voice/LiveTranscript';
import { SavedSummary } from '@/components/voice/SavedSummary';
import { VoiceFooter } from '@/components/voice/VoiceFooter';
import { isoDay } from '@/components/voice/VoiceDetailRows';
import { statusText } from '@/components/voice/VoiceStage';
import { suggestionWords } from '@/components/voice/VoiceSuggestions';
import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { html, text } from './render';

const noop = () => {};

describe('voice helpers', () => {
  it('amountDisplay formats a valid amount and echoes bad input with the currency', () => {
    expect(amountDisplay('1,250', 'INR', 'en-IN')).toMatch(/1,250/);
    // The figure Save writes, not a hundredfold of it.
    expect(amountDisplay('12,50', 'EUR', 'en-US')).toMatch(/12\.50/);
    expect(amountDisplay('abc', 'INR', 'en-IN')).toBe('abc INR');
    expect(amountDisplay('0', 'USD', 'en-US')).toBe('0 USD');
  });

  it('isoDay zero-pads month and day', () => {
    expect(isoDay(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(isoDay(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('statusText returns a distinct non-empty line for every status', () => {
    const keys = [
      'ready',
      'starting',
      'listening',
      'processing',
      'noSpeech',
      'noAmount',
      'permission',
      'error',
      'expenseReady',
      'check',
      'saving',
      'saved',
    ] as const;
    const lines = keys.map((k) => statusText(STRINGS_BY_LANGUAGE.en, k));
    for (const l of lines) expect(l.length).toBeGreaterThan(0);
    expect(new Set(lines).size).toBe(keys.length);
  });

  it('suggestionWords strips surrounding quotes and spaces only', () => {
    expect(suggestionWords('  “Paid 500 for lunch”  ')).toBe('Paid 500 for lunch');
    expect(suggestionWords('it\'s "fine"')).toBe('it\'s "fine');
  });
});

describe('voice components', () => {
  it('LiveTranscript is empty without words unless space is reserved', () => {
    expect(html(<LiveTranscript text="  " final={false} />)).toBe('');
    expect(html(<LiveTranscript text="" final={false} reserve />)).not.toBe('');
  });

  it('LiveTranscript labels interim vs final text and becomes editable when final', () => {
    const interim = html(<LiveTranscript text="paid five hundred" final={false} />);
    const final = html(<LiveTranscript text="paid five hundred" final onEdit={noop} />);
    expect(interim).toContain('paid five hundred');
    expect(final).toContain('paid five hundred');
    expect(interim).not.toBe(final);
  });

  it('VoiceFooter renders just a spacer without actions and both buttons with them', () => {
    expect(text(<VoiceFooter spec={{}} inset={10} />)).toBe('');
    const out = text(
      <VoiceFooter
        spec={{
          primary: { label: 'Save', onPress: noop, icon: 'checkmark' },
          secondary: { label: 'Cancel', onPress: noop },
        }}
        inset={0}
      />,
    );
    expect(out).toContain('Save');
    expect(out).toContain('Cancel');
  });

  it('SavedSummary shows the amount, detail, lead and edit link', () => {
    const out = html(
      <SavedSummary lead="Saved" amount="₹500" detail="Lunch · Goa" editLabel="Edit" onEdit={noop}>
        <span>extra</span>
      </SavedSummary>,
    );
    for (const s of ['Saved', '₹500', 'Lunch · Goa', 'aria-label="Edit"', 'extra'])
      expect(out).toContain(s);
    expect(html(<SavedSummary amount="₹1" detail="d" />)).not.toContain('aria-label="Edit"');
  });
});
