/**
 * Where a Review draft was made: the watch, a home-screen widget, or the app.
 * Only exact values count, so a link from anywhere else cannot put free text on
 * a draft.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { captureSourceOf, isWidgetSrc, withCaptureSource } from '@/lib/captureSource';

describe('isWidgetSrc', () => {
  it('accepts exactly "widget"', () => {
    expect(isWidgetSrc('widget')).toBe(true);
    for (const value of [undefined, null, '', 'Widget', ' widget', 'widget ', 'watch', ['widget']])
      expect(isWidgetSrc(value)).toBe(false);
  });
});

describe('captureSourceOf', () => {
  it('reads the watch and widget marks and nothing else', () => {
    expect(captureSourceOf({ source: 'watch' })).toBe('watch');
    expect(captureSourceOf({ source: 'widget', voiceTranscript: 'x' })).toBe('widget');
    expect(captureSourceOf({ source: 'sms' })).toBeNull();
    expect(captureSourceOf({ source: '<b>hi</b>' })).toBeNull();
    expect(captureSourceOf(null)).toBeNull();
    expect(captureSourceOf('widget')).toBeNull();
  });
});

describe('withCaptureSource', () => {
  it('leaves an in-app capture exactly as it was', () => {
    expect(withCaptureSource(null, null)).toBeNull();
    const parsed = { voiceBatchId: 'b' };
    expect(withCaptureSource(parsed, null)).toBe(parsed);
  });

  it('stamps the mark, keeping what the blob already held', () => {
    expect(withCaptureSource(null, 'widget')).toEqual({ source: 'widget' });
    expect(withCaptureSource({ items: [1] }, 'widget')).toEqual({ items: [1], source: 'widget' });
  });
});

describe('where the mark is set and shown', () => {
  const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

  it('the voice and capture screens stamp it only from a checked `src` param', () => {
    expect(read('src/app/voice.tsx')).toContain('isWidgetSrc(params.src)');
    expect(read('src/app/capture.tsx')).toContain('isWidgetSrc(srcParam)');
  });

  it('Review shows a Widget tag beside the Watch one', () => {
    const review = read('src/app/(tabs)/captures.tsx');
    expect(review).toContain('captureSourceOf(capture.parsed)');
    expect(review).toContain('t.captures.fromWidget');
  });
});
