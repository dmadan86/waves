/**
 * The Android voice widget saves what it heard without opening the app.
 *
 * Two halves: the drop file it writes is read strictly and filed as a Review
 * draft (pure), and the trust line holds — only the app's private drop folder
 * may write on its own; a `waves://voice?heard=` link, which any app or web page
 * can fire, still never does.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  MAX_HEARD,
  derivedId,
  parseWidgetVoiceDrop,
  widgetVoiceCaptureInput,
  widgetVoiceCaptureInputs,
} from '@/lib/widgetVoiceDropPure';

const ID = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';
const AT = new Date(2026, 11, 8, 21, 30).getTime();
const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, id: ID, heard: 'dinner 840', at: AT, ...over });

describe('reading a widget drop', () => {
  it('reads what the trampoline writes', () => {
    expect(parseWidgetVoiceDrop(file())).toEqual({ id: ID, heard: 'dinner 840', at: AT });
  });

  it('trims the sentence and lower-cases the id', () => {
    expect(parseWidgetVoiceDrop(file({ id: ID.toUpperCase(), heard: '  taxi 200 ' }))).toEqual({
      id: ID,
      heard: 'taxi 200',
      at: AT,
    });
  });

  it.each([
    ['not JSON', '{oops'],
    ['not an object', '"dinner 840"'],
    ['a non-uuid id', file({ id: '../../etc' })],
    ['no sentence', file({ heard: undefined })],
    ['a cough', file({ heard: 'a' })],
    ['an over-long sentence', file({ heard: 'x'.repeat(MAX_HEARD + 1) })],
    ['no time', file({ at: undefined })],
    ['a bad time', file({ at: -1 })],
  ])('drops %s', (_label, text) => {
    expect(parseWidgetVoiceDrop(text)).toBeNull();
  });
});

describe('filing a widget drop for Review', () => {
  it('reuses the drop id as the capture id, so a replay never doubles', () => {
    const drop = parseWidgetVoiceDrop(file())!;
    expect(widgetVoiceCaptureInput(drop, 'INR').captureId).toBe(ID);
  });

  it('carries the amount and note the on-device parser read, dated the day it was heard', () => {
    const input = widgetVoiceCaptureInput(parseWidgetVoiceDrop(file())!, 'INR');
    expect(input.amount).toBeGreaterThan(0n);
    expect(input.currency).toBe('INR');
    expect(input.expenseDate).toBe('2026-12-08');
    expect(input.rawText).toBe('dinner 840');
    expect(input.parsed).toEqual({ voiceTranscript: 'dinner 840', source: 'widget' });
  });

  it('still files a sentence with no amount, as "Amount?" with the words', () => {
    const input = widgetVoiceCaptureInput(
      parseWidgetVoiceDrop(file({ heard: 'remind me about the plumber' }))!,
      'INR',
    );
    expect(input.amount).toBe(0n);
    expect(input.description).toBe('remind me about the plumber');
  });
});

describe('a drop that names several expenses', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('items in one currency stay one summed draft, tagged widget', () => {
    const drop = parseWidgetVoiceDrop(
      file({ heard: '500 rupees for food and 80,000 rupees for Trust' }),
    )!;
    const inputs = widgetVoiceCaptureInputs(drop, 'INR');
    expect(inputs).toHaveLength(1);
    expect(inputs[0]!.captureId).toBe(ID);
    expect(inputs[0]!.amount).toBe(8050000n);
    expect(inputs[0]!.description).toBe('food 500, Trust 80000');
    expect(inputs[0]!.parsed).toMatchObject({ source: 'widget' });
  });

  it('two currencies file one draft each, sharing a batch, with ids fixed by the drop', () => {
    const drop = parseWidgetVoiceDrop(file({ heard: '$10 for dress, 16 rupees for tea' }))!;
    const inputs = widgetVoiceCaptureInputs(drop, 'INR');
    expect(inputs.map((i) => [i.currency, i.amount, i.description])).toEqual([
      ['USD', 1000n, 'dress'],
      ['INR', 1600n, 'tea'],
    ]);
    expect(inputs[0]!.captureId).toBe(ID);
    expect(inputs[1]!.captureId).toMatch(UUID);
    expect(inputs[1]!.captureId).not.toBe(ID);
    const batch = (inputs[0]!.parsed as { voiceBatchId: string }).voiceBatchId;
    expect(batch).toMatch(UUID);
    for (const input of inputs) {
      expect(input.parsed).toEqual({
        voiceTranscript: '$10 for dress, 16 rupees for tea',
        voiceBatchId: batch,
        source: 'widget',
      });
      expect(input.expenseDate).toBe('2026-12-08');
    }
    // A replay derives exactly the same ids, so nothing is filed twice.
    expect(widgetVoiceCaptureInputs(drop, 'INR').map((i) => i.captureId)).toEqual(
      inputs.map((i) => i.captureId),
    );
  });

  it('derives distinct, stable uuids', () => {
    expect(derivedId(ID, '1')).toBe(derivedId(ID.toUpperCase(), '1'));
    expect(new Set([derivedId(ID, '1'), derivedId(ID, '2'), derivedId(ID, 'batch')]).size).toBe(3);
    expect(derivedId(ID, '1')).toMatch(UUID);
  });
});

describe('who may write on their own', () => {
  const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

  it('the trampoline that writes drops is not exported', () => {
    const plugin = read('plugins/withWavesWidgets.js');
    const block = plugin.slice(plugin.indexOf('function addVoiceActivity'));
    expect(block.slice(0, block.indexOf('return androidManifest;\n}'))).toContain(
      "'android:exported': 'false'",
    );
  });

  it('drops are read only from the private files dir, never from a link', () => {
    const inbox = read('src/lib/widgetVoiceInbox.ts');
    expect(inbox).toContain('new fs.Directory(fs.Paths.document, VOICE_DROP_DIR)');
    const handler = read('src/lib/WidgetVoiceInboxHandler.tsx');
    expect(handler).not.toMatch(/useLocalSearchParams|Linking|heard=/);
  });

  it('the voice screen still files a linked-in sentence only as a draft and holds for Confirm', () => {
    const voice = read('src/app/voice-assistant.tsx');
    expect(voice).toContain('heardFromLink.current = true;');
  });

  it('the drop handler waits behind the app lock', () => {
    const layout = read('src/app/_layout.tsx');
    expect(layout.indexOf('<WidgetVoiceInbox />')).toBeGreaterThan(
      layout.indexOf('<ClipHandoffHandler />'),
    );
  });

  it('the root layout requires the drop handler lazily, off the cold-start graph', () => {
    const layout = read('src/app/_layout.tsx');
    expect(layout).not.toMatch(/^import[^;]*'@\/lib\/WidgetVoiceInboxHandler'/m);
    expect(layout).toContain("require('@/lib/WidgetVoiceInboxHandler')");
  });
});
